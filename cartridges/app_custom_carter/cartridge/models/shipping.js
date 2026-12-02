'use strict';

var base = module.superModule;
var collections = require('*/cartridge/scripts/util/collections');
var URLUtils = require('dw/web/URLUtils');
var fulfillmentHelpers = require('*/cartridge/scripts/helpers/fulfillmentHelpers');

function ShippingModel(shipment) {
    base.apply(this, arguments);

    // A BOSS destination-store search must not be constrained by store stock.
    // BOPIS continues to search for stores carrying every item in the shipment.
    if (fulfillmentHelpers.isBoss(shipment.shippingMethod)) {
        this.pickupInstoreUrl = URLUtils.url(
            'Stores-InventorySearch',
            'showMap',
            false,
            'isForm',
            false
        ).toString();
    } else {
        var products = collections.map(shipment.productLineItems, function (item) {
            var productItem = item.product ? item.product.ID : item.productID;
            return productItem + ':' + item.quantity.value;
        }).join(',');
        this.pickupInstoreUrl = URLUtils.url(
            'Stores-InventorySearch',
            'showMap',
            false,
            'products',
            products,
            'isForm',
            false
        ).toString();
    }
}

module.exports = ShippingModel;
