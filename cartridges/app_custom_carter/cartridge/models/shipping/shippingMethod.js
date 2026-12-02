'use strict';

var base = module.superModule;
var fulfillmentHelpers = require('*/cartridge/scripts/helpers/fulfillmentHelpers');

/**
 * Adds an explicit fulfillment type for rendering. `storePickupEnabled` remains
 * true for both BOPIS and BOSS so the existing pickup UI can select a store.
 */
function ShippingMethodModel(shippingMethod, shipment) {
    base.call(this, shippingMethod, shipment);
    this.fulfillmentType = fulfillmentHelpers.isBoss(shippingMethod) ? 'boss'
        : (this.storePickupEnabled ? 'bopis' : 'sth');
}

module.exports = ShippingMethodModel;
