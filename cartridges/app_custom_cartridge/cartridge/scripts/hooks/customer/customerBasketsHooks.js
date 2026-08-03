'use strict';

/**
 * @module customerBasketsHooks
 *
 * Enriches the SCAPI Shopper Customers getCustomerBaskets response - the
 * endpoint the PWA cart page reads:
 *   GET /customer/shopper-customers/v1/.../customers/{customerId}/baskets
 *
 * That response is a BasketsResult ({ baskets: [ ...basket ], total }); this
 * hook decorates each basket's product items with the same seller + price-tier
 * attributes as the getBasket hook, via the shared basketEnrichmentHelper.
 *
 * Registered against `dw.ocapi.shop.customer.baskets.modifyGETResponse_v2`.
 * NOTE for SCAPI: whitelist this hook in the Shopper Customers allowed-hooks.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var basketEnrichmentHelper = require('*/cartridge/scripts/helpers/basketEnrichmentHelper');

/**
 * @param {dw.customer.Customer} customer - the customer whose baskets are served
 * @param {Object} customerBasketsResult - the BasketsResult response ({ baskets: [] })
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse_v2(customer, customerBasketsResult) {
    try {
        if (customerBasketsResult && customerBasketsResult.baskets) {
            customerBasketsResult.baskets.forEach(function (basketResponse) {
                basketEnrichmentHelper.decorateBasketResponse(basketResponse);
            });
        }
    } catch (e) {
        Logger.getLogger('cart', 'enrich')
            .error('getCustomerBaskets enrichment failed: {0}', e.message);
    }

    return new Status(Status.OK);
}

exports.modifyGETResponse_v2 = modifyGETResponse_v2;
