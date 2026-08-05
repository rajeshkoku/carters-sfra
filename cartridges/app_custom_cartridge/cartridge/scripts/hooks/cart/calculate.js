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
var ShippingMgr = require('dw/order/ShippingMgr');
var Status = require('dw/system/Status');
var BIG_AND_BULKY_METHOD_ID = 'BigandBulky';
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
    // Full standard calculation first
    var status = baseCalculate.calculate(basket);

    // Apply Mirakl pricing if required
    applyThreePOverrides(basket);

    // Always refresh tax and totals because shipping calculation
    // may also have modified the basket.
    HookMgr.callHook(
        'dw.order.calculateTax',
        'calculateTax',
        basket
    );

    basket.updateTotals();

    return status;
};

// Shipping and tax are not customized here; the base implementations run via
// their own hook registrations in app_storefront_base.

var SMALL_CART_STANDARD_FEE = 9.95;
var FREE_SHIPPING_THRESHOLD = 99;

/**
 * Custom shipping calculation.
 * Business Rules:
 * 1. Standard subtotal < 99  => $9.95 Standard shipping applies
 * 2. Standard subtotal >= 99 => Free Standard shipping ($0)
 * 3. Big & Bulky charge is always calculated by SFCC (Product Fixed Cost)
 *    and is NOT touched here - it is applied as a separate product shipping
 *    line item by ShippingMgr.applyShippingCost.
 *
 * Covers all four scenarios:
 *   - all standard items < $99      -> $9.95 standard
 *   - all standard items >= $99     -> $0 standard
 *   - standard + big & bulky, std < $99 -> $9.95 standard + B&B fixed cost
 *   - standard + big & bulky, std >= $99 -> $0 standard + B&B fixed cost
 */
exports.calculateShipping = function (basket) {

    if (!basket) {
        return new Status(Status.OK);
    }

    collections.forEach(basket.getShipments(), function (shipment) {

        var standardSubtotal = 0;
        var hasBigBulky = false;
        var hasStandard = false;

        collections.forEach(shipment.getProductLineItems(), function (pli) {

            var product = pli.getProduct();

            if (!product) {
                return;
            }

            if (product.custom && product.custom.isBigAndBulky) {
                hasBigBulky = true;
            } else {
                hasStandard = true;
                standardSubtotal += pli.getAdjustedPrice().value;
            }
        });
        var basketSubtotal = shipment.getAdjustedMerchandizeTotalPrice().value;

        // Select shipping method BEFORE applying shipping cost
        var methods = ShippingMgr
            .getShipmentShippingModel(shipment)
            .getApplicableShippingMethods();

        var selectedMethod = null;

        collections.forEach(methods, function (method) {

            // Standard only
            if (!hasBigBulky && hasStandard) {

                if (method.ID === '001') {
                    selectedMethod = method;
                }
            }

            // Big & Bulky only
            else if (hasBigBulky && !hasStandard) {

                if (method.ID === BIG_AND_BULKY_METHOD_ID) {
                    selectedMethod = method;
                }
            }

            // Mixed cart
            else if (hasBigBulky && hasStandard) {

                if (basketSubtotal >= FREE_SHIPPING_THRESHOLD) {

                    if (method.ID === BIG_AND_BULKY_METHOD_ID) {
                        selectedMethod = method;
                    }

                } else {

                    if (method.ID === 'StandardBigandBulky') {
                        selectedMethod = method;
                    }
                }
            }
        });

        if (selectedMethod) {
            shipment.setShippingMethod(selectedMethod);
        }
    });

    // Recalculate shipping after selecting the method
    ShippingMgr.applyShippingCost(basket);

    collections.forEach(basket.getShipments(), function (shipment) {

        var shippingLineItem = shipment.getStandardShippingLineItem();

        if (!shippingLineItem) {
            return;
        }

        var standardSubtotal = 0;
        var hasBigBulky = false;
        var hasStandard = false;

        collections.forEach(shipment.getProductLineItems(), function (pli) {

            var product = pli.getProduct();

            if (!product) {
                return;
            }

            if (product.custom && product.custom.isBigAndBulky) {
                hasBigBulky = true;
            } else {
                hasStandard = true;
                standardSubtotal += pli.getAdjustedPrice().value;
            }
        });

        // Only override Standard shipping.
        // Big & Bulky shipping is calculated from Product Fixed Cost in BM.
        if (!hasBigBulky) {

            var basketSubtotal =
                basket.getAdjustedMerchandizeTotalPrice().value;

            if (basketSubtotal >= FREE_SHIPPING_THRESHOLD) {
                shippingLineItem.setPriceValue(0);
            } else {
                shippingLineItem.setPriceValue(SMALL_CART_STANDARD_FEE);
            }
        }
    });

    basket.updateTotals();

    return new Status(Status.OK);
};
