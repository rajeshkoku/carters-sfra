'use strict';

/**
 * @module myerOneMemberPrice
 *
 * CHARGE side of Myer One pricing.
 *
 * SFCC has no out-of-the-box promotion discount type that applies per-product
 * prices from a price book, so member pricing is implemented as a CUSTOM
 * promotion whose discount is computed by this script. Because it runs inside
 * the promotion engine it behaves like any other promotion: it only applies to
 * shoppers who qualify (the Myer One customer group) and it surfaces as a price
 * adjustment on the basket line item, which the FE reads as the charged price.
 *
 * Single source of truth: the member price is read via myerOnePriceHelper, the
 * same helper the display hooks use — so the charged price always equals the
 * displayed price.
 *
 * WIRING (Business Manager):
 *   1. Create a Product promotion, qualified (via its campaign) by the
 *      `Myer_One` customer group (see campaigns.xml / promotions.xml).
 *   2. Set the promotion's discount to "Custom" and reference this script.
 *   3. Ensure `app_custom_cartridge` is on the site cartridge path.
 *   Confirm the exact custom-promotion callback signature against your platform
 *   version and adjust the exported entry point if needed.
 */

var AmountDiscount = require('dw/campaign/AmountDiscount');
var Logger = require('dw/system/Logger');
var myerOnePriceHelper = require('*/cartridge/scripts/helpers/myerOnePriceHelper');

/**
 * Computes the per-unit amount-off that brings a product's price down to its
 * Myer One member price. Returns null when the product has no member price or
 * the member price is not actually lower than the current unit price (never
 * create an "increase").
 *
 * @param {dw.order.ProductLineItem} productLineItem - the qualifying line item
 * @returns {dw.campaign.Discount|null} an AmountDiscount, or null when N/A
 */
function getDiscount(productLineItem) {
    try {
        if (!productLineItem) {
            return null;
        }

        var product = productLineItem.getProduct();
        var memberPrice = myerOnePriceHelper.getMyerOnePrice(product);
        if (memberPrice === null) {
            return null;
        }

        // Current per-unit price the shopper would otherwise pay (list/sale).
        var basePriceMoney = productLineItem.getBasePrice();
        if (!basePriceMoney || !basePriceMoney.available) {
            return null;
        }

        var amountOff = basePriceMoney.value - memberPrice.value;
        if (amountOff <= 0) {
            return null;
        }

        // Per-unit amount off; the promotion engine multiplies by quantity.
        return new AmountDiscount(amountOff);
    } catch (e) {
        Logger.getLogger('myerOne', 'promotion')
            .error('Error computing Myer One discount: {0}', e.message);
        return null;
    }
}

module.exports = {
    getDiscount: getDiscount
};
