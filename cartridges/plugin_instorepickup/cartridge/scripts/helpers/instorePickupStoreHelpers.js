'use strict';

var StoreMgr = require('dw/catalog/StoreMgr');
var ProductInventoryMgr = require('dw/catalog/ProductInventoryMgr');
var Transaction = require('dw/system/Transaction');

/**
 * Gets the inventory list configured on a store.
 *
 * Stores can use the native inventory-list association or the legacy
 * inventoryListId custom attribute used by this pickup plugin.
 *
 * @param {dw.catalog.Store} store - store to inspect
 * @returns {string|null} configured inventory list ID
 */
function getInventoryListId(store) {
    if (!store) {
        return null;
    }

    return store.inventoryListID || (store.custom && store.custom.inventoryListId) || null;
}

/**
 * Sets the store and its inventory list for the given product line item.
 * @param {string} storeId - The store id
 * @param {dw.order.ProductLineItem} productLineItem - The ProductLineItem object
 */
function setStoreInProductLineItem(storeId, productLineItem) {
    Transaction.wrap(function () {
        if (storeId) {
            var store = StoreMgr.getStore(storeId);
            var inventoryListId = getInventoryListId(store);
            if (store && inventoryListId) {
                var storeinventory = ProductInventoryMgr.getInventoryList(inventoryListId);
                if (storeinventory) {
                    if (storeinventory.getRecord(productLineItem.productID)
                    && storeinventory.getRecord(productLineItem.productID).ATS.value
                    >= productLineItem.quantityValue) {
                        productLineItem.custom.fromStoreId = store.ID; // eslint-disable-line
                        // no-param-reassign
                        productLineItem.setProductInventoryList(storeinventory);
                    }
                }
            }
        }
    });
}

/**
 * Returns the available to sell value for the product at the specified store.
 * @param {Object} storeId - the store ID to lookup the inventory
 * @param {Object} productId - the product ID to lookup the inventory
 * @returns {number} - the available to sell value
 */
function getStoreInventory(storeId, productId) {
    var availableToSellValue = 0;

    var store = StoreMgr.getStore(storeId);
    var inventoryListId = getInventoryListId(store);
    if (inventoryListId) {
        var storeInventory = ProductInventoryMgr.getInventoryList(inventoryListId);
        if (storeInventory && storeInventory.getRecord(productId)) {
            availableToSellValue = storeInventory.getRecord(productId).ATS.value;
        }
    }

    return availableToSellValue;
}

module.exports = {
    setStoreInProductLineItem: setStoreInProductLineItem,
    getStoreInventory: getStoreInventory
};
