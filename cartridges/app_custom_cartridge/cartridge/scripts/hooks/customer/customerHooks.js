'use strict';

/**
 * @module customerHooks
 *
 * SCAPI / OCAPI Shop-API hook that marks every newly registered customer as a
 * Myer One member by setting Profile.custom.isMyerOne = true.
 *
 * Because the `Myer_One` customer group is DYNAMIC (rule: isMyerOne == true),
 * setting this flag on registration automatically enrolls the customer into the
 * group — which is what drives Myer One pricing.
 *
 * Registered in hooks.json against `dw.ocapi.shop.customer.afterPOST`, which
 * fires after the Shopper Customers registration:
 *   POST /customer/shopper-customers/v1/organizations/{orgId}/customers
 *
 * NOTE for SCAPI: the hook must be whitelisted in the Shopper Customers API
 * allowed-hooks or it will not be executed.
 */

var Status = require('dw/system/Status');
var Transaction = require('dw/system/Transaction');
var Logger = require('dw/system/Logger');

/**
 * Sets isMyerOne = true on the newly registered customer's profile.
 *
 * The flag is best-effort: a failure here is logged but never fails the
 * registration itself.
 *
 * @param {dw.customer.Customer} customer - the newly created customer
 * @param {Object} customerRegistration - the registration request document
 * @returns {dw.system.Status} Status.OK so registration completes
 */
function afterPOST(customer, customerRegistration) {
    try {
        if (customer && customer.profile) {
            Transaction.wrap(function () {
                customer.profile.custom.isMyerOne = true;
            });
        }
    } catch (e) {
        Logger.getLogger('myerOne', 'registration')
            .error('Failed to set isMyerOne on registration for {0}: {1}',
                customer ? customer.ID : 'unknown', e.message);
    }

    return new Status(Status.OK);
}

exports.afterPOST = afterPOST;
