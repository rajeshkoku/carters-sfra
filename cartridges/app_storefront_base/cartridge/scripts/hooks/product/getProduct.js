var Status = require('dw/system/Status');

exports.modifyGETResponse = function (product, productResponse) {

    productResponse.c_productID = product.ID;
    productResponse.c_brand = product.brand || '';
    productResponse.c_isBigAndBulky = product.custom.isBigAndBulky || false;

    return new Status(Status.OK);
};
