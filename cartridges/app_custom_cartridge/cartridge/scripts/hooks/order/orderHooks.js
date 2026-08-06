'use strict';

/**
 * @module orderHooks
 *
 * Sends 3P (marketplace) line items to Mirakl (OR01) when an order is placed
 * through the SCAPI Shopper Orders API:
 *   POST /checkout/shopper-orders/v1/.../orders
 *
 * Synchronous: runs during order placement. It is best-effort - a Mirakl
 * failure is logged and recorded on the order (miraklSyncStatus = failed) but
 * does NOT fail the SFCC order (Status.OK is always returned).
 *
 * Registered against `dw.ocapi.shop.order.afterPOST`.
 * NOTE for SCAPI: whitelist this hook in the Shopper Orders allowed-hooks.
 */

var Status = require('dw/system/Status');
var Logger = require('dw/system/Logger');
var miraklOrderHelper = require('*/cartridge/scripts/helpers/miraklOrderHelper');

/**
 * @param {dw.order.Order} order - the newly created order
 * @param {Object} orderResponse - the order response document
 * @returns {dw.system.Status} Status.OK so order placement completes
 */
function afterPOST(order, orderResponse) {
    try {
        miraklOrderHelper.submitOrder(order);
    } catch (e) {
        Logger.getLogger('mirakl', 'order')
            .error('afterPOST Mirakl submit failed for {0}: {1}',
                order ? order.getOrderNo() : 'unknown', e.message);
    }
    return new Status(Status.OK);
}

exports.afterPOST = afterPOST;
