'use strict';

/**
 * @module basketEnrichmentHelper
 *
 * Shared logic that decorates basket product items with cart-display data
 * (seller + price tiers). Used by both:
 *   - dw.ocapi.shop.basket.modifyGETResponse            (getBasket)
 *   - dw.ocapi.shop.customer.baskets.modifyGETResponse_v2 (getCustomerBaskets)
 *
 * Per product line item it adds:
 *   c_sellerName   - "Myer" for 1P; Mirakl shop_name for 3P (grouping heading)
 *   c_is3P         - marketplace flag
 *   c_listPrice    - struck-through "was" price
 *   c_salePrice    - sale price (only when actually below list)
 *   c_myerOnePrice - Myer One member price (rendered green on the FE)
 *   c_priceCurrency- 3P currency (e.g. AUD)
 *
 * Prices are exposed for all shoppers. Reuses the existing helpers - no new
 * external calls. All failures are caught so a decorate error never breaks the
 * basket response.
 */

var Logger = require('dw/system/Logger');
var ProductMgr = require('dw/catalog/ProductMgr');
var myerOnePriceHelper = require('*/cartridge/scripts/helpers/myerOnePriceHelper');
var miraklPriceHelper = require('*/cartridge/scripts/helpers/miraklPriceHelper');

var DEFAULT_SELLER = 'Myer';

/**
 * @param {dw.value.Money} money - a Money value
 * @returns {number|null} the numeric value, or null when not available
 */
function moneyValue(money) {
    return (money && money.available) ? money.value : null;
}

/**
 * Derives list & sale prices for a 1P catalog product from its price model.
 * The list price is the root (parent) price book of the active price book.
 *
 * @param {dw.catalog.Product} product - the catalog product
 * @returns {Object} { listPrice, salePrice }
 */
function getCatalogPrices(product) {
    var result = { listPrice: null, salePrice: null };

    var priceModel = product.getPriceModel();
    if (!priceModel) {
        return result;
    }

    result.salePrice = moneyValue(priceModel.getPrice());

    var priceInfo = priceModel.getPriceInfo();
    if (priceInfo && priceInfo.getPriceBook()) {
        var root = priceInfo.getPriceBook();
        while (root.getParentPriceBook()) {
            root = root.getParentPriceBook();
        }
        result.listPrice = moneyValue(priceModel.getPriceBookPrice(root.getID()));
    }

    if (result.listPrice === null) {
        result.listPrice = result.salePrice;
    }
    // Not actually on sale -> collapse the sale price so the FE shows no strike.
    if (result.salePrice !== null && result.listPrice !== null
            && result.salePrice >= result.listPrice) {
        result.salePrice = null;
    }

    return result;
}

/**
 * Decorates a single product item response with seller + price-tier attributes.
 *
 * @param {Object} productItem - a productItems[] entry
 * @returns {void}
 */
function decorateProductItem(productItem) {
    if (!productItem || !productItem.productId) {
        return;
    }

    var product = ProductMgr.getProduct(productItem.productId);
    if (!product) {
        return;
    }

    var is3P = !!(product.custom && product.custom.is3P);
    productItem.c_is3P = is3P;

    if (is3P) {
        var data = miraklPriceHelper.getMiraklData(product);
        productItem.c_sellerName = (data && data.delivery && data.delivery.sellerName)
            || DEFAULT_SELLER;
        if (data && data.prices) {
            if (data.prices.listPrice !== null) {
                productItem.c_listPrice = data.prices.listPrice;
            }
            if (data.prices.salePrice !== null) {
                productItem.c_salePrice = data.prices.salePrice;
            }
            if (data.prices.myerOnePrice !== null) {
                productItem.c_myerOnePrice = data.prices.myerOnePrice;
            }
            if (data.prices.currency) {
                productItem.c_priceCurrency = data.prices.currency;
            }
        }
    } else {
        productItem.c_sellerName = DEFAULT_SELLER;

        var catalogPrices = getCatalogPrices(product);
        if (catalogPrices.listPrice !== null) {
            productItem.c_listPrice = catalogPrices.listPrice;
        }
        if (catalogPrices.salePrice !== null) {
            productItem.c_salePrice = catalogPrices.salePrice;
        }

        var myerOne = myerOnePriceHelper.getMyerOnePrice(product);
        if (myerOne !== null) {
            productItem.c_myerOnePrice = myerOne.value;
        }
    }
}

/**
 * Decorates every product item in a single basket response document.
 *
 * @param {Object} basketResponse - a basket response with productItems[]
 * @returns {void}
 */
function decorateBasketResponse(basketResponse) {
    if (!basketResponse || !basketResponse.productItems) {
        return;
    }
    basketResponse.productItems.forEach(function (productItem) {
        try {
            decorateProductItem(productItem);
        } catch (e) {
            Logger.getLogger('cart', 'enrich')
                .error('Failed to decorate product item {0}: {1}',
                    productItem ? productItem.productId : 'unknown', e.message);
        }
    });
}

module.exports = {
    decorateProductItem: decorateProductItem,
    decorateBasketResponse: decorateBasketResponse
};
