'use strict';

/**
 * @module miraklPriceHelper
 *
 * For 3P (marketplace) products, fetches the Mirakl offer and extracts:
 *   - prices   -> list / sale / Myer One
 *   - delivery -> seller, shipping options (per zone), lead time, in-store flag
 *
 * Reuses the existing LocalServiceRegistry service (app_custom_mirakl
 * MiraklService) via a cross-cartridge require, so the HTTP/service plumbing is
 * not duplicated. The Mirakl response is cached (custom cache "MiraklOffers") so
 * a product GET does not make a live marketplace call every time; both the price
 * and delivery extractors read from that single cached response.
 *
 * Price mapping (offers[].all_prices[]):
 *   - entry WITHOUT a MYERONE channel context (base pricing):
 *       unit_origin_price   -> list price
 *       unit_discount_price -> sale price (only when present AND below list)
 *   - entry WITH context.channel_codes containing "MYERONE":
 *       price               -> Myer One price
 *
 * Delivery mapping (offer):
 *   shop_name            -> seller name ("Sent by ...")
 *   logistic_class.label -> shipping method name ("Standard")
 *   shipping_types[]     -> per-zone shipping options (label, price, price type, zone)
 *   leadtime_to_ship     -> lead time (days)
 *   3P product           -> availableInStore = false (delivery only)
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
 * Picks the offer to use: the first active offer, else the first offer.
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
 * Resolves the offer for a product from a (cached) Mirakl response.
 *
 * @param {Object} response - parsed Mirakl response
 * @param {string} miraklProductId - the product id used in the request
 * @returns {Object|null} the selected offer, or null
 */
function resolveOffer(response, miraklProductId) {
    if (!response || !response.products || !response.products.length) {
        return null;
    }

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

    return selectOffer(product.offers);
}

/**
 * Extracts list / sale / Myer One prices from an offer.
 *
 * @param {Object} offer - the selected Mirakl offer
 * @returns {Object|null} { listPrice, salePrice, myerOnePrice, currency } or null
 */
function extractPrices(offer) {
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
 * Extracts seller / shipping / delivery info from an offer (for the PDP
 * delivery block).
 *
 * @param {Object} offer - the selected Mirakl offer
 * @returns {Object|null} delivery info, or null
 */
function extractDeliveryInfo(offer) {
    if (!offer) {
        return null;
    }

    var shippingTypes = offer.shipping_types || [];
    var shippingOptions = [];
    for (var i = 0; i < shippingTypes.length; i++) {
        var st = shippingTypes[i];
        shippingOptions.push({
            code: st.code || null,
            label: st.label || null,
            priceType: st.shipping_price_type || null,
            price: toNumber(st.shipping_price_unit),
            zoneCode: st.shipping_zone_code || null,
            zoneLabel: st.shipping_zone_label || null,
            shippingDeadline: st.shipping_deadline || null
        });
    }

    return {
        sellerName: offer.shop_name || null,
        sellerId: offer.shop_id || null,
        sellerSku: offer.shop_sku || null,
        logisticClass: (offer.logistic_class && offer.logistic_class.label) || null,
        leadTimeToShip: toNumber(offer.leadtime_to_ship),
        minShippingPrice: toNumber(offer.min_shipping_price),
        minShippingZone: offer.min_shipping_zone || null,
        // 3P marketplace items are fulfilled by the seller, not stocked in store.
        availableInStore: false,
        shippingOptions: shippingOptions
    };
}

/**
 * Extracts the fields needed to place a Mirakl order (OR01) from an offer.
 *
 * @param {Object} offer - the selected Mirakl offer
 * @returns {Object|null} order-relevant offer data, or null
 */
function extractOrderInfo(offer) {
    if (!offer) {
        return null;
    }
    var shippingTypeCode = offer.min_shipping_type
        || (offer.shipping_types && offer.shipping_types.length && offer.shipping_types[0].code)
        || null;
    return {
        offerId: offer.offer_id !== undefined && offer.offer_id !== null
            ? String(offer.offer_id) : null,
        shopId: offer.shop_id || null,
        shopName: offer.shop_name || null,
        shopSku: offer.shop_sku || null,
        shippingTypeCode: shippingTypeCode,
        leadTimeToShip: toNumber(offer.leadtime_to_ship),
        currency: offer.currency_iso_code || null
    };
}

/**
 * Fetches (and caches) the Mirakl response for a 3P product and returns the
 * selected offer, or null when the product is not 3P / has no Mirakl id / the
 * call fails.
 *
 * @param {dw.catalog.Product} product - the product being served
 * @returns {Object|null} the selected Mirakl offer
 */
function getOffer(product) {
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

    return resolveOffer(response, miraklProductId);
}

/**
 * Returns both prices and delivery info for a 3P product from one offer read.
 *
 * @param {dw.catalog.Product} product - the product being served
 * @returns {Object|null} { prices, delivery } or null
 */
function getMiraklData(product) {
    try {
        var offer = getOffer(product);
        if (!offer) {
            return null;
        }
        return {
            prices: extractPrices(offer),
            delivery: extractDeliveryInfo(offer),
            order: extractOrderInfo(offer)
        };
    } catch (e) {
        Logger.getLogger('mirakl', 'price')
            .error('Error resolving Mirakl data for {0}: {1}',
                product ? product.ID : 'unknown', e.message);
        return null;
    }
}

/**
 * Backwards-compatible helper returning only prices.
 *
 * @param {dw.catalog.Product} product - the product being served
 * @returns {Object|null} price object or null
 */
function getMiraklPrices(product) {
    var data = getMiraklData(product);
    return data ? data.prices : null;
}

module.exports = {
    getMiraklData: getMiraklData,
    getMiraklPrices: getMiraklPrices,
    // exported for unit testing
    extractPrices: extractPrices,
    extractDeliveryInfo: extractDeliveryInfo,
    extractOrderInfo: extractOrderInfo
};
