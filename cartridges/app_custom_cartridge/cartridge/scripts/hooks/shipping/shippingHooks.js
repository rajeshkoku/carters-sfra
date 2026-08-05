'use strict';

/**
 * @module shippingHooks
 *
 * SCAPI / OCAPI Shop-API hook that filters the applicable shipping methods
 * returned for a basket shipment.
 *
 * Purpose: the "BigAndBulky" shipping method should only be offered when the
 * basket actually contains an oversized product (Product.custom.isBigAndBulky).
 * All the tier PRICING (free standard for Gold/Platinum, free B&B for Platinum,
 * free-over-$99 for everyone) is handled by promotions + the shipping method
 * price table - this hook only controls method availability.
 *
 * Registered in hooks.json. Fires for:
 *   GET /checkout/shopper-baskets/.../baskets/{id}/shipments/{sid}/shipping-methods
 *
 * IMPORTANT (SCAPI):
 *   1. Confirm the exact hook extension-point name against the OCAPI/SCAPI hook
 *      reference for your platform version before relying on it in production.
 *   2. The hook must be whitelisted in the SCAPI allowed-hooks config for the
 *      Shopper Baskets API, or it will not be executed.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var collections = require('*/cartridge/scripts/util/collections');
var BIG_AND_BULKY_METHOD_ID = 'BigandBulky';
var FREE_SHIPPING_THRESHOLD = 99;

/**
 * Determines whether a basket contains at least one Big & Bulky product.
 *
 * @param {dw.order.Basket} basket - the basket being evaluated
 * @returns {boolean} true if any product line item is flagged big & bulky
 */
function basketHasBigAndBulkyItem(basket) {
    if (!basket) {
        return false;
    }

    var hasBulky = false;

    collections.forEach(basket.getProductLineItems(), function (pli) {
        var product = pli.getProduct();
        if (product && product.custom && product.custom.isBigAndBulky) {
            hasBulky = true;
        }
    });

    return hasBulky;
}

/**
 * Removes the Big & Bulky method from the response document when the basket
 * has no oversized items.
 *
 * @param {dw.order.Basket} basket - the basket being served
 * @param {dw.order.Shipment} shipment - the shipment the methods apply to
 * @param {dw.ocapi.shop.basket.ShippingMethodResult} shippingMethodResult - response doc to mutate
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function getStandardSubtotal(basket) {
    var subtotal = 0;

    collections.forEach(basket.getProductLineItems(), function (pli) {

        var product = pli.getProduct();

        if (
            product &&
            !(product.custom && product.custom.isBigAndBulky)
        ) {
            subtotal += pli.getAdjustedPrice().value;
        }
    });

    return subtotal;
}

function modifyGETResponse(basket, shipment, shippingMethodResult) {

    try {

        if (!shippingMethodResult ||
            !shippingMethodResult.applicableShippingMethods) {
            return new Status(Status.OK);
        }

        var hasBigBulky = basketHasBigAndBulkyItem(basket);
        var basketSubtotal = basket.getAdjustedMerchandizeTotalPrice().value;
        var hasStandard = false;
        collections.forEach(basket.getProductLineItems(), function (pli) {

            var product = pli.getProduct();

            if (
                product &&
                !(product.custom && product.custom.isBigAndBulky)
            ) {
                hasStandard = true;
            }
        });

        shippingMethodResult.applicableShippingMethods =
            shippingMethodResult.applicableShippingMethods.filter(function (method) {

                // Standard only
                if (!hasBigBulky && hasStandard) {

                    return method.id === '001';
                }

                // Big & Bulky only
                if (hasBigBulky && !hasStandard) {

                    return method.id === BIG_AND_BULKY_METHOD_ID;
                }

                // Mixed cart
                if (hasBigBulky && hasStandard) {

                    if (basketSubtotal >= FREE_SHIPPING_THRESHOLD) {

                        return method.id === BIG_AND_BULKY_METHOD_ID;
                    }

                    return method.id === 'StandardBigandBulky';
                }

                return false;
            });

    } catch (e) {

        Logger.getLogger('shippingHooks', 'modifyGETResponse')
            .error(e.message);
    }

    return new Status(Status.OK);
}


exports.modifyGETResponse = modifyGETResponse;
