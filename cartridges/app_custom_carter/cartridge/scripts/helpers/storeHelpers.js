'use strict';

var base = module.superModule;

/**
 * StoreMgr postal-code searches require a country. Base SFRA takes that country
 * from IP geolocation, which makes a US RefArch storefront searched from India
 * look for postal code 10001 in India. Search in the active storefront locale
 * instead, while retaining the pickup plugin's inventory filtering.
 *
 * @returns {Object} store-locator view model
 */
function getStores(radius, postalCode, lat, long, geolocation, showMap, url, products) {
    var Locale = require('dw/util/Locale');
    var locale = Locale.getLocale(request.locale); // eslint-disable-line no-undef
    var localeGeolocation = {
        countryCode: locale.country,
        latitude: geolocation.latitude,
        longitude: geolocation.longitude
    };

    return base.getStores(
        radius,
        postalCode,
        lat,
        long,
        localeGeolocation,
        showMap,
        url,
        products
    );
}

module.exports = {
    getStores: getStores
};

Object.keys(base).forEach(function (prop) {
    // eslint-disable-next-line no-prototype-builtins
    if (!module.exports.hasOwnProperty(prop)) {
        module.exports[prop] = base[prop];
    }
});
