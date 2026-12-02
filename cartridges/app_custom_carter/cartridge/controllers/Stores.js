'use strict';

var server = require('server');
var cache = require('*/cartridge/scripts/middleware/cache');
server.extend(module.superModule);

/**
 * BOPIS passes product IDs to filter stores by available inventory. BOSS has no
 * product filter because warehouse stock is shipped to the selected store. The
 * pickup plugin serializes an absent filter as `products=null`, which it then
 * treats as a real product ID and returns no stores.
 */
server.replace('InventorySearch', cache.applyDefaultCache, function (req, res, next) {
    var renderTemplateHelper = require('*/cartridge/scripts/renderTemplateHelper');
    var URLUtils = require('dw/web/URLUtils');
    var storeHelpers = require('*/cartridge/scripts/helpers/storeHelpers');

    var radius = req.querystring.radius;
    var postalCode = req.querystring.postalCode;
    var lat = req.querystring.lat;
    var long = req.querystring.long;
    var showMap = req.querystring.showMap || false;
    var horizontalView = req.querystring.horizontalView || false;
    var isForm = req.querystring.isForm || false;
    var productsValue = req.querystring.products;
    var products = productsValue ? productsValue.split(',').map(function (item) {
        var product = item.split(':');
        return { id: product[0], quantity: product[1] };
    }) : null;
    var url = productsValue
        ? URLUtils.url('Stores-FindStores', 'showMap', showMap, 'products', productsValue).toString()
        : URLUtils.url('Stores-FindStores', 'showMap', showMap).toString();

    var storesModel = storeHelpers.getStores(
        radius,
        postalCode,
        lat,
        long,
        req.geolocation,
        showMap,
        url,
        products
    );
    var viewData = {
        stores: storesModel,
        horizontalView: horizontalView,
        isForm: isForm,
        showMap: showMap
    };

    storesModel.storesResultsHtml = storesModel.stores
        ? renderTemplateHelper.getRenderedHtml(viewData, 'storeLocator/storeLocatorNoDecorator')
        : null;
    res.json(storesModel);
    next();
});

module.exports = server.exports();
