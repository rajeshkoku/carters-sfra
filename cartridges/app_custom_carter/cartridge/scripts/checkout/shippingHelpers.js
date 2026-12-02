'use strict';

var base = module.superModule;
var collections = require('*/cartridge/scripts/util/collections');
var fulfillmentHelpers = require('*/cartridge/scripts/helpers/fulfillmentHelpers');

/**
 * Whether a custom attribute is defined for an extensible object. Checking
 * before reading prevents an unknown-dynamic-property exception on instances
 * where the optional export attributes have not been imported yet.
 *
 * @param {dw.object.ExtensibleObject} object - object containing custom data
 * @param {string} attributeID - custom attribute ID
 * @returns {boolean} whether the attribute exists
 */
function hasCustomAttribute(object, attributeID) {
    if (!object) {
        return false;
    }

    var objectDefinition = object.describe();
    return !!(objectDefinition
        && objectDefinition.getCustomAttributeDefinition(attributeID));
}

/**
 * Mark a BOPIS shipment against its source-store inventory, or mark a BOSS
 * shipment with its destination store only. BOSS stock remains allocated from
 * the normal warehouse inventory list.
 *
 * @param {dw.order.Shipment} shipment - shipment to update
 * @param {string} storeId - pickup/destination store ID
 */
function markShipmentForPickup(shipment, storeId) {
    var StoreMgr = require('dw/catalog/StoreMgr');
    var ProductInventoryMgr = require('dw/catalog/ProductInventoryMgr');
    var Transaction = require('dw/system/Transaction');
    var store = StoreMgr.getStore(storeId);
    var inventoryListId = store && (store.inventoryListID
        || (store.custom && store.custom.inventoryListId));
    var storeInventory = inventoryListId
        ? ProductInventoryMgr.getInventoryList(inventoryListId) : null;

    if (!store) {
        return;
    }

    Transaction.wrap(function () {
        collections.forEach(shipment.productLineItems, function (lineItem) {
            lineItem.custom.fromStoreId = storeId; // eslint-disable-line no-param-reassign
            // A BOSS order is fulfilled from warehouse inventory. BOPIS uses
            // either the native Store inventory-list association or the
            // plugin's legacy inventoryListId custom attribute.
            lineItem.setProductInventoryList(
                fulfillmentHelpers.isBoss(shipment.shippingMethod) ? null : storeInventory
            );
        });
        if (storeId) {
            shipment.custom.fromStoreId = storeId; // eslint-disable-line no-param-reassign
            if (hasCustomAttribute(shipment, 'storeName')) {
                shipment.custom.storeName = store.name; // eslint-disable-line no-param-reassign
            }
            shipment.custom.shipmentType = 'instore'; // eslint-disable-line no-param-reassign
        }
    });
}

/**
 * Save the pickup person from a shopper address for a selected BOPIS/BOSS
 * shipment. Missing optional metadata is ignored until it is imported.
 *
 * @param {dw.order.Shipment} shipment - shipment to update
 * @param {string} firstName - address first name
 * @param {string} lastName - address last name
 * @param {boolean} overwrite - replace an existing pickup contact
 */
function setPickupContact(shipment, firstName, lastName, overwrite) {
    var Transaction = require('dw/system/Transaction');
    var normalizedFirstName = firstName ? firstName.toString().trim().substring(0, 50) : '';
    var normalizedLastName = lastName ? lastName.toString().trim().substring(0, 50) : '';
    var pickupSelected = shipment && shipment.shippingMethod
        && shipment.shippingMethod.custom.storePickupEnabled
        && hasCustomAttribute(shipment, 'fromStoreId')
        && shipment.custom.fromStoreId;
    var attributesExist = hasCustomAttribute(shipment, 'pickUpFirstName')
        && hasCustomAttribute(shipment, 'pickUpLastName');
    var hasContact = attributesExist && shipment.custom.pickUpFirstName
        && shipment.custom.pickUpLastName;

    if (!pickupSelected || !attributesExist || !normalizedFirstName || !normalizedLastName
        || (hasContact && !overwrite)) {
        return;
    }

    Transaction.wrap(function () {
        shipment.custom.pickUpFirstName = normalizedFirstName; // eslint-disable-line no-param-reassign
        shipment.custom.pickUpLastName = normalizedLastName; // eslint-disable-line no-param-reassign
    });
}

/**
 * Remove every store-fulfillment marker when a shopper changes an item back
 * to STH. The pickup plugin removes only `fromStoreId`, which leaves its
 * billing helper treating the shipment as a pickup shipment.
 *
 * @param {dw.order.Shipment} shipment - shipment to reset
 */
function markShipmentForShipping(shipment) {
    var Transaction = require('dw/system/Transaction');

    base.markShipmentForShipping(shipment);
    Transaction.wrap(function () {
        shipment.custom.shipmentType = null; // eslint-disable-line no-param-reassign
        if (hasCustomAttribute(shipment, 'storeName')) {
            shipment.custom.storeName = null; // eslint-disable-line no-param-reassign
        }
        if (hasCustomAttribute(shipment, 'pickUpFirstName')) {
            shipment.custom.pickUpFirstName = null; // eslint-disable-line no-param-reassign
        }
        if (hasCustomAttribute(shipment, 'pickUpLastName')) {
            shipment.custom.pickUpLastName = null; // eslint-disable-line no-param-reassign
        }
    });
}

module.exports = {
    markShipmentForPickup: markShipmentForPickup,
    markShipmentForShipping: markShipmentForShipping,
    setPickupContact: setPickupContact
};

Object.keys(base).forEach(function (prop) {
    // eslint-disable-next-line no-prototype-builtins
    if (!module.exports.hasOwnProperty(prop)) {
        module.exports[prop] = base[prop];
    }
});
