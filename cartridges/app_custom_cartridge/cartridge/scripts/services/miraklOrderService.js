'use strict';

/**
 * @module miraklOrderService
 *
 * Mirakl OR01 order-creation service (POST /api/orders) via LocalServiceRegistry.
 * Reuses the Mirakl base URL (service credential) and bearer token (miraklConfig).
 *
 * CONFIG (Business Manager, via services.xml):
 *   - Service credential URL = Mirakl base URL, e.g. https://nagarroau-dev.mirakl.net
 *   - Bearer token = set in miraklConfig (Site preference with dev-token fallback).
 */

var LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
var miraklConfig = require('*/cartridge/scripts/config/miraklConfig');

var SERVICE_ID = 'MiraklOrdersService';

var miraklOrderService = LocalServiceRegistry.createService(SERVICE_ID, {
    /**
     * @param {dw.svc.HTTPService} svc - service instance
     * @param {Object} payload - the OR01 request object
     * @returns {string} the JSON request body
     */
    createRequest: function (svc, payload) {
        var base = svc.getURL() || '';
        svc.setURL(base + '/api/orders');
        svc.setRequestMethod('POST');
        svc.addHeader('Accept', 'application/json');
        svc.addHeader('Content-Type', 'application/json');
        svc.addHeader('Authorization', miraklConfig.getAuthorization());
        return typeof payload === 'string' ? payload : JSON.stringify(payload);
    },

    /**
     * @param {dw.svc.HTTPService} svc - service instance
     * @param {dw.net.HTTPClient} httpClient - the completed client
     * @returns {Object} parsed JSON response
     */
    parseResponse: function (svc, httpClient) {
        return JSON.parse(httpClient.text);
    },

    // Never leak the bearer token into the service log.
    filterLogMessage: function (msg) {
        return msg ? msg.replace(/bearer\s+[A-Za-z0-9._-]+/gi, 'bearer ***') : msg;
    }
});

/**
 * Posts an OR01 order-creation request.
 *
 * @param {Object} payload - the OR01 request object
 * @returns {dw.svc.Result} the service result (check .ok / .object / .errorMessage)
 */
function createOrder(payload) {
    return miraklOrderService.call(payload);
}

module.exports = {
    SERVICE_ID: SERVICE_ID,
    createOrder: createOrder
};
