'use strict';

/**
 * @module productHooks
 *
 * SCAPI / OCAPI Shop-API hook that augments the GET product response document
 * with custom (c_) attributes.
 *
 * Registered in hooks.json against `dw.ocapi.shop.product.modifyGETResponse`,
 * which the SCAPI Shopper Products API reuses for:
 *   GET /product/shopper-products/v1/organizations/{orgId}/products/{id}
 *   GET /product/shopper-products/v1/organizations/{orgId}/products
 *
 * NOTE for SCAPI: the hook must also be whitelisted in the SCAPI settings
 * (Shopper Products API -> allowed hooks) or it will not be executed.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var myerOnePriceHelper = require('*/cartridge/scripts/helpers/myerOnePriceHelper');
var miraklPriceHelper = require('*/cartridge/scripts/helpers/miraklPriceHelper');

/**
 * Applies Mirakl marketplace prices AND delivery info to the response for a 3P
 * product, from a single offer read.
 *
 * Prices map to: list (`c_miraklListPrice`), sale (`c_miraklSalePrice`), and
 * Myer One (`c_myerOnePrice`, shared with the catalog member-pricing feature so
 * the FE reads one attribute). The active `price` is set to the sale price when
 * present, otherwise the list price.
 *
 * Delivery info (`c_miraklDelivery`) powers the PDP delivery block: seller
 * ("Sent by ..."), per-zone shipping options (method label + price), lead time,
 * and the in-store availability flag (3P is delivery only).
 *
 * @param {dw.catalog.Product} product - the 3P product
 * @param {dw.ocapi.shop.product.Product} productResponse - response doc to mutate
 * @returns {boolean} true when Mirakl data was applied
 */
function applyMiraklPrices(product, productResponse) {
    var data = miraklPriceHelper.getMiraklData(product);
    if (!data) {
        return false;
    }

    productResponse.c_is3P = true;

    var prices = data.prices;
    if (prices) {
        if (prices.currency) {
            productResponse.c_miraklCurrency = prices.currency;
        }
        if (prices.listPrice !== null) {
            productResponse.c_miraklListPrice = prices.listPrice;
        }
        if (prices.salePrice !== null) {
            productResponse.c_miraklSalePrice = prices.salePrice;
        }

        productResponse.c_hasMyerOnePrice = prices.myerOnePrice !== null;
        if (prices.myerOnePrice !== null) {
            productResponse.c_myerOnePrice = prices.myerOnePrice;
        }

        // Effective active price for a 3P product: sale when present, else list.
        var effective = prices.salePrice !== null ? prices.salePrice : prices.listPrice;
        if (effective !== null) {
            productResponse.price = effective;
        }
    }

    if (data.delivery) {
        // Complex object; the FE picks the shipping option matching the shopper's
        // postcode/zone. If your platform does not serialize complex c_ attributes
        // on the product document, JSON.stringify this instead.
        productResponse.c_miraklDelivery = data.delivery;
    }

    return true;
}

/**
 * Adds custom attributes to the product response document.
 *
 * Any attribute that should surface in the API payload MUST be prefixed with
 * `c_`; OCAPI/SCAPI silently drops attributes that are not.
 *
 * Pricing branches on the product source:
 *  - 3P (marketplace) products (`custom.is3P`): prices come live from Mirakl
 *    (list / sale / Myer One), keyed by `custom.miraklProductId`.
 *  - Catalog products: the Myer One member price comes from the price book
 *    (cache-friendly split; the charged price is applied at the basket).
 *
 * The response stays IMPERSONAL (same document for guests and members) so it
 * remains edge-cacheable.
 *
 * @param {dw.catalog.Product} product - the SFCC product being served
 * @param {dw.ocapi.shop.product.Product} productResponse - the response document to mutate
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse(product, productResponse) {
    try {
        if (!product || !productResponse) {
            return new Status(Status.OK);
        }

        if (product.custom && product.custom.is3P) {
            applyMiraklPrices(product, productResponse);
        } else {
            var myerOnePrice = myerOnePriceHelper.getMyerOnePrice(product);
            productResponse.c_hasMyerOnePrice = myerOnePrice !== null;
            if (myerOnePrice !== null) {
                productResponse.c_myerOnePrice = myerOnePrice.value;
            }
        }
    } catch (e) {
        // Never fail the API response because of a hook error; log and continue.
        Logger.getLogger('productHooks', 'modifyGETResponse')
            .error('Error in modifyGETResponse for product {0}: {1}',
                product ? product.ID : 'unknown', e.message);
    }

    return new Status(Status.OK);
}

exports.modifyGETResponse = modifyGETResponse;
