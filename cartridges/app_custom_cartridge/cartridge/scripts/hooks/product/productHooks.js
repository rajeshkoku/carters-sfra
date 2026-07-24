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

/**
 * Adds custom attributes to the product response document.
 *
 * Any attribute that should surface in the API payload MUST be prefixed with
 * `c_`; OCAPI/SCAPI silently drops attributes that are not.
 *
 * Myer One pricing (cache-friendly split): the product response stays IMPERSONAL
 * — the same document for guests and members — so it remains edge-cacheable. We
 * expose the member price as DISPLAY data (`c_myerOnePrice`); the FE decides how
 * to render it based on auth state, and the actual charged price is applied at
 * the basket via the Myer One promotion. Both read the same price book, so the
 * displayed and charged prices stay consistent.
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

        var myerOnePrice = myerOnePriceHelper.getMyerOnePrice(product);
        productResponse.c_hasMyerOnePrice = myerOnePrice !== null;
        if (myerOnePrice !== null) {
            productResponse.c_myerOnePrice = myerOnePrice.value;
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
