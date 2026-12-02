'use strict';

var base = module.superModule;
var collections = require('*/cartridge/scripts/util/collections');
var ProductInventoryMgr = require('dw/catalog/ProductInventoryMgr');
var StoreMgr = require('dw/catalog/StoreMgr');
var fulfillmentHelpers = require('*/cartridge/scripts/helpers/fulfillmentHelpers');

/**
 * Validate BOPIS stock from either a native Store inventory-list association
 * or the pickup plugin's legacy inventoryListId custom attribute. BOSS items
 * retain their normal warehouse availability validation.
 *
 * @param {dw.order.Basket} basket - current basket
 * @returns {Object} validation result
 */
function validateProducts(basket) {
    var result = {
        error: false,
        hasInventory: true
    };

    collections.forEach(basket.productLineItems, function (item) {
        if (item.product === null || !item.product.online) {
            result.error = true;
            return;
        }

        var isBoss = fulfillmentHelpers.isBoss(
            item.shipment && item.shipment.shippingMethod
        );
        if (item.custom.fromStoreId && !isBoss) {
            var store = StoreMgr.getStore(item.custom.fromStoreId);
            var inventoryListId = store && (store.inventoryListID
                || (store.custom && store.custom.inventoryListId));
            var storeInventory = inventoryListId
                ? ProductInventoryMgr.getInventoryList(inventoryListId) : null;
            var inventoryRecord = storeInventory
                ? storeInventory.getRecord(item.productID) : null;

            result.hasInventory = result.hasInventory && !!inventoryRecord
                && inventoryRecord.ATS.value >= item.quantityValue;
        } else {
            var availabilityLevels = item.product.availabilityModel
                .getAvailabilityLevels(item.quantityValue);
            result.hasInventory = result.hasInventory
                && availabilityLevels.notAvailable.value === 0;
        }
    });

    return result;
}

module.exports = {
    validateProducts: validateProducts
};

Object.keys(base).forEach(function (prop) {
    // eslint-disable-next-line no-prototype-builtins
    if (!module.exports.hasOwnProperty(prop)) {
        module.exports[prop] = base[prop];
    }
});
