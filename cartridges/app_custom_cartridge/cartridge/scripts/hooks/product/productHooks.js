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

/**
 * Adds custom attributes to the product response document.
 *
 * Any attribute that should surface in the API payload MUST be prefixed with
 * `c_`; OCAPI/SCAPI silently drops attributes that are not.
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

        // Example custom attribute — replace with real business logic.
        productResponse.c_isNew = product.custom && product.custom.isNew ? product.custom.isNew : false;
    } catch (e) {
        // Never fail the API response because of a hook error; log and continue.
        Logger.getLogger('productHooks', 'modifyGETResponse')
            .error('Error in modifyGETResponse for product {0}: {1}',
                product ? product.ID : 'unknown', e.message);
    }

    return new Status(Status.OK);
}

exports.modifyGETResponse = modifyGETResponse;
