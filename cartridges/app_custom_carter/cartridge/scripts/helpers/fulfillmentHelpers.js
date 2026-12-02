'use strict';

/**
 * The BOSS shipping-method ID. Keep this ID aligned with the method created in
 * Business Manager. The value is intentionally isolated here so it is not
 * scattered through controller logic.
 */
var BOSS_METHOD_ID = 'BOSS';

function isBoss(shippingMethod) {
    return shippingMethod && shippingMethod.ID === BOSS_METHOD_ID;
}

function isStoreFulfillment(shippingMethod) {
    return shippingMethod && shippingMethod.custom && shippingMethod.custom.storePickupEnabled;
}

module.exports = {
    BOSS_METHOD_ID: BOSS_METHOD_ID,
    isBoss: isBoss,
    isStoreFulfillment: isStoreFulfillment
};
