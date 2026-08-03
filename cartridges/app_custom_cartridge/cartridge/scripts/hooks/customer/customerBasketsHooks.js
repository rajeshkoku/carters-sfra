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
 * Robustness: the exact argument order of the modify hook can vary by platform
 * version (and there is both a `modifyGETResponse` and a `modifyGETResponse_v2`
 * variant), so the enrichment scans ALL arguments for the object that actually
 * carries the baskets (or a single basket) rather than assuming a position.
 * It also logs, so the instance log shows whether the hook fired and how many
 * baskets it decorated - use this to diagnose a "no c_ fields" report:
 *   - log line present with count > 0  -> hook fires; check c_ serialization
 *   - "found no baskets" warning        -> hook fires but shape unexpected
 *   - NO log line at all                -> hook not invoked (deploy / whitelist)
 *
 * Registered against BOTH `dw.ocapi.shop.customer.baskets.modifyGETResponse`
 * and `...modifyGETResponse_v2`. Whitelist them in the Shopper Customers
 * allowed-hooks if your SCAPI config gates hooks.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var basketEnrichmentHelper = require('*/cartridge/scripts/helpers/basketEnrichmentHelper');

var LOG = Logger.getLogger('cart', 'enrich');

/**
 * Finds and decorates the baskets carried by the hook arguments, regardless of
 * argument position or variant.
 *
 * @param {Object} hookArguments - the `arguments` object of the hook function
 * @returns {void}
 */
function enrich(hookArguments) {
    var basketsResult = null;
    var singleBasket = null;

    for (var i = 0; i < hookArguments.length; i++) {
        var arg = hookArguments[i];
        if (!arg) {
            continue;
        }
        // Probe defensively: on Script API objects (e.g. dw.customer.Customer)
        // reading an unknown property THROWS rather than returning undefined,
        // so guard each access and just skip that argument.
        // Note: in a hook the OCAPI document's array properties are
        // dw.util.List (NOT JS arrays), so detect via isIterable, not .forEach.
        try {
            if (!basketsResult && basketEnrichmentHelper.isIterable(arg.baskets)) {
                basketsResult = arg;
                break;
            }
        } catch (e) {
            // not the baskets result - keep scanning
        }
        try {
            if (!singleBasket && basketEnrichmentHelper.isIterable(arg.productItems)) {
                singleBasket = arg;
            }
        } catch (e2) {
            // not a single basket - keep scanning
        }
    }

    if (basketsResult) {
        LOG.info('getCustomerBaskets hook: decorating basket(s)');
        basketEnrichmentHelper.iterateItems(basketsResult.baskets, function (basketResponse) {
            basketEnrichmentHelper.decorateBasketResponse(basketResponse);
        });
    } else if (singleBasket) {
        LOG.info('getCustomerBaskets hook: decorating single basket');
        basketEnrichmentHelper.decorateBasketResponse(singleBasket);
    } else {
        LOG.warn('getCustomerBaskets hook fired but found no baskets/productItems in {0} arg(s)',
            hookArguments.length);
    }
}

/**
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse_v2() {
    try {
        enrich(arguments);
    } catch (e) {
        LOG.error('getCustomerBaskets enrichment (v2) failed: {0}', e.message);
    }
    return new Status(Status.OK);
}

/**
 * @returns {dw.system.Status} Status.OK so the pipeline continues
 */
function modifyGETResponse() {
    try {
        enrich(arguments);
    } catch (e) {
        LOG.error('getCustomerBaskets enrichment failed: {0}', e.message);
    }
    return new Status(Status.OK);
}

exports.modifyGETResponse_v2 = modifyGETResponse_v2;
exports.modifyGETResponse = modifyGETResponse;
