'use strict';

/**
 * @module miraklOrderHelper
 *
 * Builds and submits a Mirakl OR01 (order creation) request from an SFCC order
 * containing 3P (marketplace) line items.
 *
 * Mapping summary (SFCC order -> OR01):
 *   commercial_id            <- order.orderNo
 *   customer.email/id        <- order.customerEmail
 *   customer addresses       <- billing/shipping address (state/country/zone are
 *                               POC-static via miraklConfig; see note there)
 *   offers[].offer_id        <- Mirakl offer_id (fetched via miraklPriceHelper)
 *   offers[].shipping_type_code <- Mirakl shipping type (fetched)
 *   offers[].price/offer_price  <- line item TAX-INCLUDED gross price
 *   offers[].taxes           <- { GST, rate=taxRate*100, amount=line tax }
 *   offers[].quantity        <- line item quantity
 *   offers[].shipping_price  <- 0 (3P ships free)
 *   offers[].shipping_taxes  <- { GST, rate=10, amount=shipping tax }
 *   delivery_date            <- now + leadtime_to_ship (derived)
 *   channel/tax mode/workflow/scored/zone <- static (miraklConfig)
 *
 * One request is sent with all 3P offers; Mirakl splits it into one order per
 * shop (order_id = commercial_id + "-A/-B").
 */

var Transaction = require('dw/system/Transaction');
var Logger = require('dw/system/Logger');
var Calendar = require('dw/util/Calendar');
var StringUtils = require('dw/util/StringUtils');
var collections = require('*/cartridge/scripts/util/collections');
var miraklConfig = require('*/cartridge/scripts/config/miraklConfig');
var miraklPriceHelper = require('*/cartridge/scripts/helpers/miraklPriceHelper');
var miraklOrderService = require('*/cartridge/scripts/services/miraklOrderService');

var LOG = Logger.getLogger('mirakl', 'order');
var DATE_FMT = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'";

/**
 * Rounds to 2 decimal places.
 *
 * @param {number} value - the value to round
 * @returns {number} the rounded value
 */
function round2(value) {
    var numericValue = Number(value);

    // Number.EPSILON is not available in all SFCC server-side JavaScript
    // runtimes. Using it when undefined produces NaN, which JSON.stringify
    // serializes as null and Mirakl treats as an empty amount.
    if (!isFinite(numericValue)) {
        return 0;
    }

    return Math.round((numericValue + 0.0000001) * 100) / 100;
}

/**
 * Builds the earliest/latest delivery window from the Mirakl lead time.
 *
 * @param {number} leadDays - leadtime_to_ship in days
 * @returns {Object} { earliest, latest } ISO-8601 strings
 */
function deliveryWindow(leadDays) {
    var lead = leadDays || 2;
    var earliest = new Calendar();
    earliest.add(Calendar.DAY_OF_YEAR, lead);
    var latest = new Calendar();
    latest.add(Calendar.DAY_OF_YEAR, lead + 1);
    return {
        earliest: StringUtils.formatCalendar(earliest, DATE_FMT),
        latest: StringUtils.formatCalendar(latest, DATE_FMT)
    };
}

/**
 * Maps an SFCC order address to a Mirakl address. State / country / zone are
 * POC-static (see miraklConfig).
 *
 * @param {dw.order.OrderAddress} addr - the SFCC address
 * @returns {Object|null} the Mirakl address
 */
function buildAddress(addr) {
    if (!addr) {
        return null;
    }
    return {
        firstname: addr.firstName || '',
        lastname: addr.lastName || '',
        street_1: addr.address1 || '',
        street_2: addr.address2 || '',
        city: addr.city || '',
        zip_code: addr.postalCode || '',
        phone: addr.phone || '',
        country: miraklConfig.POC_COUNTRY,
        country_iso_code: miraklConfig.POC_COUNTRY_ISO3,
        state: miraklConfig.POC_STATE
    };
}

/**
 * Builds the offers[] array from the order's 3P line items.
 *
 * @param {dw.order.Order} order - the SFCC order
 * @returns {Array} the OR01 offers array (empty if no orderable 3P items)
 */
function buildOffers(order) {
    var offers = [];

    collections.forEach(order.getAllProductLineItems(), function (pli) {
        var product = pli.getProduct();
        if (!product || !product.custom || !product.custom.is3P) {
            return;
        }

        var data = miraklPriceHelper.getMiraklData(product);
        if (!data || !data.order || !data.order.offerId) {
            LOG.warn('Skipping 3P line {0}: no Mirakl offer id available', pli.productID);
            return;
        }

        var qty = pli.getQuantityValue() || 1;
        var grossMoney = pli.getAdjustedGrossPrice();
        var netPrice = pli.getAdjustedNetPrice();
        var extendedGross = grossMoney && grossMoney.available ? grossMoney.value : pli.getPriceValue();
        var unitGross = round2(extendedGross / qty);
        var taxMoney = pli.getAdjustedTax();
        var taxRate = 10;
        var shippingMoney = pli.shipment ? pli.shipment.adjustedShippingTotalNetPrice : null;
        var shippingPrice = shippingMoney && shippingMoney.available ? Number(shippingMoney.value) : 0;
        // A non-numeric Money value would otherwise become null in JSON and be
        // rejected by Mirakl as an empty shipping tax amount.
        if (!isFinite(shippingPrice)) {
            shippingPrice = 0;
        }
        var shippingTax = round2(shippingPrice * taxRate / 100);

        offers.push({
            offer_id: data.order.offerId,
            currency_iso_code: data.order.currency || order.getCurrencyCode(),
            delivery_date: deliveryWindow(data.order.leadTimeToShip),
            quantity: qty,
            offer_price: netPrice.value,
            price: netPrice.value,
            shipping_price: shippingPrice,
            shipping_type_code: data.order.shippingTypeCode,
            taxes: [{
                code: miraklConfig.TAX_CODE,
                rate: taxRate,
                amount: pli.tax.value
            }],
            shipping_taxes: [{
                code: miraklConfig.TAX_CODE,
                rate: taxRate,
                amount: shippingTax
            }]
        });
    });

    return offers;
}

/**
 * Builds the full OR01 request payload for an order.
 *
 * @param {dw.order.Order} order - the SFCC order
 * @param {Array} offers - the prebuilt offers array
 * @returns {Object} the OR01 request object
 */
function buildOrderRequest(order, offers) {
    var billing = order.getBillingAddress();
    var shipment = order.getDefaultShipment();
    var shipping = shipment ? shipment.getShippingAddress() : null;

    return {
        channel_code: miraklConfig.ORDER_CHANNEL_CODE,
        commercial_id: order.getOrderNo(),
        customer: {
            customer_id: order.getCustomerEmail(),
            email: order.getCustomerEmail(),
            firstname: billing ? billing.firstName : '',
            lastname: billing ? billing.lastName : '',
            locale: miraklConfig.CUSTOMER_LOCALE,
            billing_address: buildAddress(billing),
            shipping_address: buildAddress(shipping || billing)
        },
        customer_directly_pays_seller: miraklConfig.CUSTOMER_DIRECTLY_PAYS_SELLER,
        offers: offers,
        order_tax_mode: miraklConfig.ORDER_TAX_MODE,
        payment_workflow: miraklConfig.ORDER_PAYMENT_WORKFLOW,
        scored: miraklConfig.ORDER_SCORED,
        shipping_zone_code: miraklConfig.POC_SHIPPING_ZONE_CODE
    };
}

/**
 * Submits an order's 3P line items to Mirakl (OR01) and records the result on
 * the SFCC order. No-op when the order has no orderable 3P items. Never throws -
 * failures are logged and marked on the order so order placement is not blocked.
 *
 * @param {dw.order.Order} order - the SFCC order just placed
 * @returns {dw.svc.Result|null} the service result, or null when nothing to send
 */
function submitOrder(order) {
    if (!order) {
        return null;
    }

    try {
        var offers = buildOffers(order);
        if (!offers.length) {
            return null;
        }

        var payload = buildOrderRequest(order, offers);
        var result = miraklOrderService.createOrder(payload);

        Transaction.wrap(function () {
            order.custom.miraklCommercialId = order.getOrderNo();
            if (result && result.ok && result.object && result.object.orders) {
                var ids = [];
                result.object.orders.forEach(function (o) {
                    ids.push(o.order_id);
                });
                order.custom.miraklOrderIds = ids.join(',');
                order.custom.miraklOrderState = result.object.orders.length
                    ? result.object.orders[0].order_state : '';
                order.custom.miraklSyncStatus = 'sent';
            } else {
                order.custom.miraklSyncStatus = 'failed';
                LOG.error('Mirakl OR01 failed for order {0}: {1}',
                    order.getOrderNo(), result ? result.errorMessage : 'no result');
            }
        });

        return result;
    } catch (e) {
        LOG.error('Mirakl OR01 submit error for order {0}: {1}',
            order.getOrderNo(), e.message);
        try {
            Transaction.wrap(function () {
                order.custom.miraklSyncStatus = 'failed';
            });
        } catch (e2) {
            // ignore write-back failure
        }
        return null;
    }
}

module.exports = {
    submitOrder: submitOrder,
    // exported for unit testing
    buildOrderRequest: buildOrderRequest,
    buildOffers: buildOffers
};
