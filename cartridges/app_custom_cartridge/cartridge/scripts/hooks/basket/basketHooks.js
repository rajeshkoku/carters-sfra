'use strict';

/**
 * @module basketHooks
 *
 * Enriches the SCAPI Shopper Baskets GET response (getBasket) so the cart page
 * can render a seller grouping heading and the price tiers per line item.
 *
 * The decoration logic is shared with the getCustomerBaskets hook via
 * basketEnrichmentHelper.
 *
 * Registered against `dw.ocapi.shop.basket.modifyGETResponse`.
 * NOTE for SCAPI: whitelist this hook in the Shopper Baskets allowed-hooks.
 */

var Status = require('dw/system/Status');
var basketEnrichmentHelper = require('*/cartridge/scripts/helpers/basketEnrichmentHelper');

/**
 * @param {dw.order.Basket} basket - the basket being served
 * @param {dw.ocapi.shop.basket.Basket} basketResponse - the response doc to mutate
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse(basket, basketResponse) {
    basketEnrichmentHelper.decorateBasketResponse(basketResponse);
    return new Status(Status.OK);
}

exports.modifyGETResponse = modifyGETResponse;
