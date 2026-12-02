'use strict';

var server = require('server');
server.extend(module.superModule);

/**
 * Use the billing contact for guest pickup orders. For registered shoppers it
 * is only a fallback when the selected/default/new shipping address did not
 * provide a pickup name during the shipping stage.
 */
server.append('SubmitPayment', function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var collections = require('*/cartridge/scripts/util/collections');
    var shippingHelpers = require('*/cartridge/scripts/checkout/shippingHelpers');
    var billingForm = server.forms.getForm('billing');
    var firstName = billingForm.addressFields.firstName.value;
    var lastName = billingForm.addressFields.lastName.value;
    var billingData = res.getViewData();
    var overwrite = !(req.currentCustomer.raw.authenticated
        && req.currentCustomer.raw.registered);

    // The base route only exposes validated address data in its view data.
    if (billingData && billingData.address && firstName && lastName) {
        this.on('route:BeforeComplete', function () {
            var currentBasket = BasketMgr.getCurrentBasket();
            if (!currentBasket) {
                return;
            }

            collections.forEach(currentBasket.shipments, function (shipment) {
                shippingHelpers.setPickupContact(shipment, firstName, lastName, overwrite);
            });
        });
    }

    return next();
});

module.exports = server.exports();
