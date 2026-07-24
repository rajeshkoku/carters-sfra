'use strict';

var LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
var Logger = require('dw/system/Logger');

var miraklService = LocalServiceRegistry.createService('MiraklProductsService', {

    createRequest: function (svc, params) {

        svc.setRequestMethod('GET');
        svc.addHeader('Accept', 'application/json');

        if (params.authorization) {
            svc.addHeader('Authorization', params.authorization);
        }

        svc.setURL(svc.getURL() + params.path + '?' + params.queryString);

        Logger.info('Mirakl URL: {0}', svc.getURL());

        return '';
    },

    parseResponse: function (svc, client) {
        return JSON.parse(client.text);
    },

    filterLogMessage: function (msg) {
        return msg;
    }
});

module.exports = {

    getOffers: function (params) {

        var query = [];

        query.push('all_channels=true');
        query.push('all_shipping_zones=true');

        if (params.channelCodes) {
            query.push('channel_codes=' + encodeURIComponent(params.channelCodes));
        }

        if (params.productIds) {
            query.push('product_ids=' + encodeURIComponent(params.productIds));
        }

        return miraklService.call({
            path: '/api/products/offers',
            queryString: query.join('&'),
            authorization: params.authorization
        });
    }
};
