var Status = require('dw/system/Status');

exports.modifyGETResponse = function (product, productResponse) {

    productResponse.c_productID = product.ID;
    productResponse.c_brand = product.brand || '';

    return new Status(Status.OK);
};
