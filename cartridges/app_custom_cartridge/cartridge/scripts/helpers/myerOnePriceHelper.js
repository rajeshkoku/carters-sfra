'use strict';

/**
 * @module myerOnePriceHelper
 *
 * Single source of truth for the Myer One member price. Both the DISPLAY side
 * (product / search response hooks) and the CHARGE side (custom promotion
 * discount) read the price through here, so the number a shopper sees can never
 * drift from the number they are charged.
 *
 * The Myer One price book is intentionally NOT assigned as an active site price
 * book (otherwise its price would become the active price for guests too). To
 * read it anyway, we temporarily add it to the request's applicable price books,
 * read the price, then restore the original set so nothing else is affected.
 */

var PriceBookMgr = require('dw/catalog/PriceBookMgr');
var Logger = require('dw/system/Logger');
var collections = require('*/cartridge/scripts/util/collections');

var MYER_ONE_PRICEBOOK_ID = 'myer-one-prices';

/**
 * Converts a dw.util.Collection to a plain array.
 *
 * @param {dw.util.Collection} collection - collection to convert
 * @returns {Array} array with the same elements
 */
function toArray(collection) {
    var arr = [];
    collections.forEach(collection, function (item) {
        arr.push(item);
    });
    return arr;
}

/**
 * Reads the Myer One member price for a single product.
 *
 * @param {dw.catalog.Product} product - product to price
 * @returns {dw.value.Money|null} the member price, or null when the product has
 *          no entry in the Myer One price book / the book is unavailable
 */
function getMyerOnePrice(product) {
    if (!product) {
        return null;
    }

    var memberBook = PriceBookMgr.getPriceBook(MYER_ONE_PRICEBOOK_ID);
    if (!memberBook) {
        return null;
    }

    var originalBooks = toArray(PriceBookMgr.getApplicablePriceBooks());
    var price = null;

    try {
        PriceBookMgr.setApplicablePriceBooks(memberBook);
        var money = product.getPriceModel().getPriceBookPrice(MYER_ONE_PRICEBOOK_ID);
        if (money && money.available && money.value > 0) {
            price = money;
        }
    } catch (e) {
        Logger.getLogger('myerOne', 'price')
            .error('Error reading Myer One price for {0}: {1}',
                product.ID, e.message);
    } finally {
        // Always restore the request's original applicable price books.
        if (originalBooks.length) {
            PriceBookMgr.setApplicablePriceBooks.apply(PriceBookMgr, originalBooks);
        }
    }

    return price;
}

module.exports = {
    MYER_ONE_PRICEBOOK_ID: MYER_ONE_PRICEBOOK_ID,
    getMyerOnePrice: getMyerOnePrice
};
