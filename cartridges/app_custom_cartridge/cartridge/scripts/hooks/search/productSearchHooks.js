'use strict';

/**
 * @module productSearchHooks
 *
 * SCAPI / OCAPI Shop-API hook that enriches product search hits (PLP / search
 * tiles) with the Myer One display price, mirroring the product-detail hook so
 * the member price is available on grids as well as PDP.
 *
 * Registered in hooks.json against `dw.ocapi.shop.product_search.modifyGETResponse`,
 * which the SCAPI Shopper Search API reuses for:
 *   GET /search/shopper-search/v1/organizations/{orgId}/product-search
 *
 * Like the product hook, this keeps the response IMPERSONAL (same for guest and
 * member) so it stays cacheable.
 *
 * NOTES for SCAPI:
 *   1. The hook must be whitelisted in the Shopper Search API allowed-hooks.
 *   2. Custom (`c_`) attributes on search hits are more constrained than on
 *      product documents. Confirm `c_myerOnePrice` serializes on hits for your
 *      platform version; if it does not, denormalize the member price into a
 *      returnable product attribute (via a job) and surface it through search
 *      instead.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var ProductMgr = require('dw/catalog/ProductMgr');
var myerOnePriceHelper = require('*/cartridge/scripts/helpers/myerOnePriceHelper');

/**
 * Adds `c_myerOnePrice` / `c_hasMyerOnePrice` to each product search hit.
 *
 * @param {dw.catalog.ProductSearchModel} productSearchResult - the executed search
 * @param {dw.ocapi.shop.product_search.ProductSearchResult} productSearchResponse - response doc to mutate
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse(productSearchResult, productSearchResponse) {
    try {
        if (!productSearchResponse || !productSearchResponse.hits) {
            return new Status(Status.OK);
        }

        productSearchResponse.hits.forEach(function (hit) {
            if (!hit || !hit.productId) {
                return;
            }
            var product = ProductMgr.getProduct(hit.productId);
            var myerOnePrice = myerOnePriceHelper.getMyerOnePrice(product);
            hit.c_hasMyerOnePrice = myerOnePrice !== null;
            if (myerOnePrice !== null) {
                hit.c_myerOnePrice = myerOnePrice.value;
            }
        });
    } catch (e) {
        Logger.getLogger('myerOne', 'search')
            .error('Error enriching search hits with Myer One price: {0}', e.message);
    }

    return new Status(Status.OK);
}

exports.modifyGETResponse = modifyGETResponse;
