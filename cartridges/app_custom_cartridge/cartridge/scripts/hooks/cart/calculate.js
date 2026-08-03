'use strict';

/**
 * @module calculate (custom override)
 *
 * Overrides `dw.order.calculate` to make the CHARGED price of 3P (marketplace)
 * product line items match the Mirakl price shown on the PDP.
 *
 * Why this is needed: the SCAPI product-GET hook only decorates the product read
 * response; it does not price the basket. Basket line items are priced by SFCC's
 * price model (catalog price books), which for a marketplace product is not the
 * Mirakl price. So without this, the cart price diverges from the PDP price.
 *
 * How it works: delegate the full calculation to the base SFRA hook, then for
 * each 3P line item override the unit price with the Mirakl price (same cached
 * offer the display side reads, so displayed == charged), and refresh tax +
 * totals so the change propagates.
 *
 * Pricing rule (confirmed):
 *   - guest / anonymous            -> Mirakl sale price (falls back to list)
 *   - logged-in Myer One member    -> Mirakl Myer One price
 *
 * Registration: `dw.order.calculate` in app_custom_cartridge/hooks.json. This is
 * a replace-style hook, so app_custom_cartridge must sit BEFORE app_storefront_base
 * on the cartridge path; this module delegates to the base implementation.
 * `dw.order.calculate` runs automatically for SCAPI/OCAPI basket operations, so
 * no SCAPI allowed-hooks whitelisting is required for it.
 */

var HookMgr = require('dw/system/HookMgr');
var Logger = require('dw/system/Logger');
var collections = require('*/cartridge/scripts/util/collections');
var baseCalculate = require('app_storefront_base/cartridge/scripts/hooks/cart/calculate');
var miraklPriceHelper = require('*/cartridge/scripts/helpers/miraklPriceHelper');

var MYERONE_GROUP_ID = 'Myer_One';

/**
 * Determines whether the basket's customer is a logged-in Myer One member.
 *
 * @param {dw.order.Basket} basket - the basket being calculated
 * @returns {boolean} true when authenticated and in the Myer_One customer group
 */
function isMyerOneMember(basket) {
    var customer = basket ? basket.getCustomer() : null;
    if (!customer || !customer.authenticated) {
        return false;
    }
    var member = false;
    collections.forEach(customer.getCustomerGroups(), function (group) {
        if (group && group.ID === MYERONE_GROUP_ID) {
            member = true;
        }
    });
    return member;
}

/**
 * Selects the Mirakl unit price for the current customer.
 *
 * @param {Object} prices - { listPrice, salePrice, myerOnePrice }
 * @param {boolean} memberPricing - whether Myer One member pricing applies
 * @returns {number|null} the unit price to charge, or null
 */
function selectUnitPrice(prices, memberPricing) {
    if (memberPricing && prices.myerOnePrice !== null && prices.myerOnePrice !== undefined) {
        return prices.myerOnePrice;
    }
    if (prices.salePrice !== null && prices.salePrice !== undefined) {
        return prices.salePrice;
    }
    if (prices.listPrice !== null && prices.listPrice !== undefined) {
        return prices.listPrice;
    }
    return null;
}

/**
 * Removes all price adjustments from a product line item. Used to stop catalog
 * promotions (e.g. the Myer One price-book promotion) from stacking on top of
 * the Mirakl-authoritative price for 3P items.
 *
 * @param {dw.order.ProductLineItem} productLineItem - the line item to clear
 * @returns {void}
 */
function removePriceAdjustments(productLineItem) {
    var adjustments = [];
    collections.forEach(productLineItem.getPriceAdjustments(), function (adjustment) {
        adjustments.push(adjustment);
    });
    adjustments.forEach(function (adjustment) {
        productLineItem.removePriceAdjustment(adjustment);
    });
}

/**
 * Overrides the unit price of every 3P product line item with its Mirakl price.
 *
 * @param {dw.order.Basket} basket - the basket being calculated
 * @returns {boolean} true when at least one line item price was overridden
 */
function applyThreePOverrides(basket) {
    if (!basket) {
        return false;
    }

    var memberPricing = isMyerOneMember(basket);
    var changed = false;

    collections.forEach(basket.getAllProductLineItems(), function (productLineItem) {
        try {
            var product = productLineItem.getProduct();
            if (!product || !product.custom || !product.custom.is3P) {
                return;
            }

            var data = miraklPriceHelper.getMiraklData(product);
            if (!data || !data.prices) {
                return;
            }

            var unit = selectUnitPrice(data.prices, memberPricing);
            if (unit !== null) {
                // Mirakl is the sole pricing authority for 3P items. Strip any
                // price adjustments first (e.g. the catalog Myer One price-book
                // promotion) so they don't stack on top of the Mirakl price and
                // skew the total by the promotion's stale adjustment.
                removePriceAdjustments(productLineItem);

                // setPriceValue takes the UNIT price; SFCC computes the extended
                // price as unit * quantity (matches base calculateProductPrices).
                productLineItem.setPriceValue(unit);
                changed = true;
            }
        } catch (e) {
            Logger.getLogger('mirakl', 'basket')
                .error('3P price override failed for {0}: {1}',
                    productLineItem ? productLineItem.productID : 'unknown', e.message);
        }
    });

    return changed;
}

/**
 * @param {dw.order.Basket} basket - the basket to calculate
 * @returns {dw.system.Status} the base calculation status
 */
exports.calculate = function (basket) {
    // Full standard calculation first (product prices, promotions, shipping, tax,
    // totals) so non-3P items and everything else behave normally.
    var status = baseCalculate.calculate(basket);

    // Then override 3P line item prices and refresh tax + totals.
    if (applyThreePOverrides(basket)) {
        HookMgr.callHook('dw.order.calculateTax', 'calculateTax', basket);
        basket.updateTotals();
    }

    return status;
};

// Shipping and tax are not customized here; the base implementations run via
// their own hook registrations in app_storefront_base.
