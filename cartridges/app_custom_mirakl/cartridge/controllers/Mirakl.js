'use strict';

var server = require('server');
var MiraklService = require('*/cartridge/scripts/services/MiraklService');

server.get('Products', function (req, res, next) {

    var result = MiraklService.getOffers({
        allChannels: true,
        allShippingZones: true,
        channelCodes: 'MYERONE',
        productIds: '292853620',

        // Replace with the SAME Bearer token that worked in Postman
        authorization: 'bearer eyJraWQiOiJ2NmtGd2FYSWFjcUxWN3JFaXZNUmJqVTZFalhMakEzSlFhOV9LMzZxd2k0IiwiYWxnIjoiUlMyNTYifQ.eyJpc3MiOiJodHRwczovL2F1dGgtZGV2Lm1pcmFrbC5uZXQiLCJzdWIiOiJkQ1RrMENzd0hmQ3BkWS1KYXpGZlJ5WmtMaXBjSnR0TFdhbVhNajBhIiwiYXVkIjoibXBfdGVuYW50Om5hZ2Fycm9hdS1kZXYiLCJodHRwczovL21pcmFrbC5jb20vdHlwIjoib2F0djEiLCJpYXQiOjE3NjA0MjY1NTMsImp0aSI6IjAxSzdHU0pXSFQ1MjdXM0s5S0FLMEJIRzcxIn0.Zx6JFvrPcd_2pxXsAwgHC1YVDBb8LuD8FiBG_ndCizSHWoSPnv7mgQKLWtDkxoKhCOCm4Oog9Fxpllad68BXxcpbkVgQlfF7M6dy0rNSwL54axh8XGW4XY4Zqt4Y7UUCV5HPC4E-DxFWMI08Kqy1gxIkB8mN0s14PNCFRdnCRb3k36hvi3I-OspKSqFbDypmYGtrf-WJDaI8qJ2uqIa9fn8EeX-SQ4QsplML4Nzd89drTEH6sj7v3oYFFSlG8AsvHP-lTPOu_6laNYTL6g0G782tFmOpCzs831ImAaf4e_zKUp6MqjinVra_dEAEGwrqHc6r9FXcqOahe-O5nE5UZw'
    });

    if (result.ok) {
        res.json(result.object);
    } else {
        res.json({
            success: false,
            status: result.status,
            errorMessage: result.errorMessage,
            error: result.error
        });
    }

    return next();
});

module.exports = server.exports();