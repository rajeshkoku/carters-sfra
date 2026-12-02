'use strict';

var server = require('server');
server.extend(module.superModule);

/**
 * Store the pickup contact from the selected/default/new shipping address.
 * The selected store itself is persisted by markShipmentForPickup in the
 * inherited pickup controller.
 */
server.append('SubmitShipping', function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var shippingHelpers = require('*/cartridge/scripts/checkout/shippingHelpers');

    var currentBasket = BasketMgr.getCurrentBasket();
    if (!currentBasket) {
        return next();
    }

    var shipmentUUID = req.querystring.shipmentUUID || req.form.shipmentUUID;
    var shipment = shipmentUUID
        ? shippingHelpers.getShipmentByUUID(currentBasket, shipmentUUID)
        : currentBasket.defaultShipment;

    if (shipment && shipment.shippingMethod && req.form.storeId
        && shipment.shippingMethod.custom.storePickupEnabled) {
        var shippingForm = server.forms.getForm('shipping');
        var addressFields = shippingForm.shippingAddress.addressFields;
        var firstName = addressFields.firstName.value;
        var lastName = addressFields.lastName.value;

        // The inherited pickup controller first clears store fulfillment data,
        // then reapplies the selected store in its BeforeComplete handlers.
        // Register last so the pickup contact survives that reset.
        this.on('route:BeforeComplete', function () {
            shippingHelpers.setPickupContact(shipment, firstName, lastName, true);
        });
    }

    return next();
});

/**
 * Split product line items into independently configurable shipments without
 * clearing BOPIS/BOSS fulfillment data. The pickup plugin appends a handler
 * that converts every shipment back to STH; replacing this route prevents that
 * data loss while retaining the standard SFRA response contract.
 */
server.replace('ToggleMultiShip', server.middleware.https, function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var Transaction = require('dw/system/Transaction');
    var Resource = require('dw/web/Resource');
    var AccountModel = require('*/cartridge/models/account');
    var OrderModel = require('*/cartridge/models/order');
    var URLUtils = require('dw/web/URLUtils');
    var collections = require('*/cartridge/scripts/util/collections');
    var Locale = require('dw/util/Locale');
    var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
    var basketCalculationHelpers = require('*/cartridge/scripts/helpers/basketCalculationHelpers');
    var shippingHelpers = require('*/cartridge/scripts/checkout/shippingHelpers');
    var UUIDUtils = require('dw/util/UUIDUtils');

    var currentBasket = BasketMgr.getCurrentBasket();
    if (!currentBasket) {
        res.json({
            error: true,
            cartError: true,
            fieldErrors: [],
            serverErrors: [],
            redirectUrl: URLUtils.url('Cart-Show').toString()
        });
        return next();
    }

    var usingMultiShipping = req.form.usingMultiShip === 'true';
    req.session.privacyCache.set('usingMultiShipping', usingMultiShipping);

    if (usingMultiShipping) {
        Transaction.wrap(function () {
            // Snapshot avoids iterating shipments created during the split.
            var shipments = currentBasket.shipments.toArray();
            shipments.forEach(function (shipment) {
                if (shipment.productLineItems.length <= 1) {
                    return;
                }

                var methodID = shipment.shippingMethod ? shipment.shippingMethod.ID : null;
                var storeId = shipment.custom.fromStoreId;
                collections.forEach(shipment.productLineItems, function (lineItem) {
                    var newShipment = currentBasket.createShipment(UUIDUtils.createUUID());
                    lineItem.setShipment(newShipment);

                    if (shipment.shippingAddress) {
                        COHelpers.copyShippingAddressToShipment({
                            address: shipment.shippingAddress,
                            shippingMethod: methodID
                        }, newShipment);
                    }

                    shippingHelpers.selectShippingMethod(newShipment, methodID);
                    if (storeId) {
                        shippingHelpers.markShipmentForPickup(newShipment, storeId);
                    }
                });
            });

            COHelpers.ensureNoEmptyShipments(req);
            basketCalculationHelpers.calculateTotals(currentBasket);
        });
    } else {
        // Collapsing mixed fulfillment shipments would silently turn BOPIS or
        // BOSS items into STH. Keep the split intact until a single fulfillment
        // choice has been made for all items.
        var hasStoreFulfillment = false;
        collections.forEach(currentBasket.shipments, function (shipment) {
            hasStoreFulfillment = hasStoreFulfillment || !!shipment.custom.fromStoreId;
        });
        if (hasStoreFulfillment && currentBasket.shipments.length > 1) {
            req.session.privacyCache.set('usingMultiShipping', true);
            res.json({
                error: true,
                fieldErrors: [],
                serverErrors: [Resource.msg('error.mixed.fulfillment.multiship', 'fulfillment', null)]
            });
            return next();
        }

        Transaction.wrap(function () {
            var defaultShipment = currentBasket.defaultShipment;
            collections.forEach(currentBasket.shipments, function (shipment) {
                if (!shipment.default) {
                    collections.forEach(shipment.productLineItems, function (lineItem) {
                        lineItem.setShipment(defaultShipment);
                    });
                    currentBasket.removeShipment(shipment);
                }
            });
            shippingHelpers.selectShippingMethod(defaultShipment);
            defaultShipment.createShippingAddress();
            COHelpers.ensureNoEmptyShipments(req);
            basketCalculationHelpers.calculateTotals(currentBasket);
        });
    }

    var currentLocale = Locale.getLocale(req.locale.id);
    var basketModel = new OrderModel(currentBasket, {
        usingMultiShipping: usingMultiShipping,
        countryCode: currentLocale.country,
        containerView: 'basket'
    });

    res.json({
        customer: new AccountModel(req.currentCustomer),
        order: basketModel
    });
    return next();
});

module.exports = server.exports();
