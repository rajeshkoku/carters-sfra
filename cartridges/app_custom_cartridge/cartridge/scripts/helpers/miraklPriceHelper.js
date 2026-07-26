'use strict';

/**
 * @module miraklPriceHelper
 *
 * For 3P (marketplace) products, fetches offer prices from Mirakl and maps them
 * to list / sale / Myer One prices for the SCAPI product response.
 *
 * Reuses the existing LocalServiceRegistry service (app_custom_mirakl
 * MiraklService) via a cross-cartridge require, so the HTTP/service plumbing is
 * not duplicated.
 *
 * Mapping (from offers[].all_prices[]):
 *   - the entry WITHOUT a MYERONE channel context is the base pricing:
 *       unit_origin_price   -> list price
 *       unit_discount_price -> sale price (only when present AND below list)
 *   - the entry WITH context.channel_codes containing "MYERONE":
 *       price               -> Myer One price
 *
 * The Mirakl response is cached (custom cache "MiraklOffers") so a product GET
 * does not make a live marketplace call every time.
 */

var CacheMgr = require('dw/system/CacheMgr');
var Logger = require('dw/system/Logger');
var MiraklService = require('*/cartridge/scripts/services/MiraklService');
var miraklConfig = require('*/cartridge/scripts/config/miraklConfig');

var CACHE_ID = 'MiraklOffers';
var MYERONE_CHANNEL = 'MYERONE';

/**
 * Coerces a value to a number, or null when it is null/undefined/empty.
 *
 * @param {*} value - raw value
 * @returns {number|null} numeric value or null
 */
function toNumber(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    var num = Number(value);
    return isNaN(num) ? null : num;
}

/**
 * Returns true when an all_prices entry is scoped to the MYERONE channel.
 *
 * @param {Object} priceEntry - an all_prices entry
 * @returns {boolean} whether the entry targets the MYERONE channel
 */
function isMyerOneEntry(priceEntry) {
    var codes = priceEntry && priceEntry.context && priceEntry.context.channel_codes;
    return !!(codes && codes.indexOf(MYERONE_CHANNEL) >= 0);
}

/**
 * Picks the offer to price from: the first active offer, else the first offer.
 *
 * @param {Array} offers - product offers
 * @returns {Object|null} the chosen offer
 */
function selectOffer(offers) {
    if (!offers || !offers.length) {
        return null;
    }
    for (var i = 0; i < offers.length; i++) {
        if (offers[i] && offers[i].active) {
            return offers[i];
        }
    }
    return offers[0];
}

/**
 * Extracts list / sale / Myer One prices from a Mirakl response.
 *
 * @param {Object} response - parsed Mirakl response
 * @param {string} miraklProductId - the product id used in the request
 * @returns {Object|null} { listPrice, salePrice, myerOnePrice, currency } or null
 */
function extractPrices(response, miraklProductId) {
    if (!response || !response.products || !response.products.length) {
        return null;
    }

    // Prefer the product whose sku matches; fall back to the first product.
    var product = null;
    for (var p = 0; p < response.products.length; p++) {
        if (String(response.products[p].product_sku) === String(miraklProductId)) {
            product = response.products[p];
            break;
        }
    }
    if (!product) {
        product = response.products[0];
    }

    var offer = selectOffer(product.offers);
    if (!offer) {
        return null;
    }

    var allPrices = offer.all_prices || [];
    var baseEntry = null;
    var myerOneEntry = null;

    for (var i = 0; i < allPrices.length; i++) {
        if (isMyerOneEntry(allPrices[i])) {
            if (!myerOneEntry) {
                myerOneEntry = allPrices[i];
            }
        } else if (!baseEntry) {
            baseEntry = allPrices[i];
        }
    }

    var prices = {
        listPrice: null,
        salePrice: null,
        myerOnePrice: null,
        currency: offer.currency_iso_code || null
    };

    if (baseEntry) {
        prices.listPrice = toNumber(baseEntry.unit_origin_price);
        var sale = toNumber(baseEntry.unit_discount_price);
        // Only treat it as a sale when it is actually lower than the list price.
        if (sale !== null && (prices.listPrice === null || sale < prices.listPrice)) {
            prices.salePrice = sale;
        }
    }

    if (myerOneEntry) {
        prices.myerOnePrice = toNumber(myerOneEntry.price);
    }

    return prices;
}

/**
 * Returns Mirakl prices for a product, or null when the product is not 3P, has
 * no Mirakl id, or the marketplace call/parse fails.
 *
 * @param {dw.catalog.Product} product - the product being served
 * @returns {Object|null} { listPrice, salePrice, myerOnePrice, currency } or null
 */
function getMiraklPrices(product) {
    try {
        if (!product || !product.custom || !product.custom.is3P) {
            return null;
        }

        var miraklProductId = product.custom.miraklProductId;
        if (!miraklProductId) {
            return null;
        }
        miraklProductId = String(miraklProductId);

        var cache = CacheMgr.getCache(CACHE_ID);
        var response = cache.get('offers_' + miraklProductId, function () {
            var result = MiraklService.getOffers({
                channelCodes: miraklConfig.CHANNEL_CODE,
                productIds: miraklProductId,
                authorization: miraklConfig.getAuthorization()
            });
            // Returning null here is not cached, so failures retry next time.
            return (result && result.ok) ? result.object : null;
        });

        if (!response) {
            return null;
        }

        return extractPrices(response, miraklProductId);
    } catch (e) {
        Logger.getLogger('mirakl', 'price')
            .error('Error resolving Mirakl prices for {0}: {1}',
                product ? product.ID : 'unknown', e.message);
        return null;
    }
}

module.exports = {
    getMiraklPrices: getMiraklPrices,
    // exported for unit testing
    extractPrices: extractPrices
};
