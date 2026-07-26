'use strict';

/**
 * @module miraklConfig
 *
 * Central config for Mirakl marketplace calls.
 *
 * SECURITY NOTE: the bearer token is a secret (and a JWT that will eventually
 * rotate). For production, set it in a protected Site custom preference named
 * `miraklBearerToken` (or move it to the service credential) so it is not stored
 * in source. The DEFAULT_BEARER_TOKEN fallback below is the fixed dev token so
 * the feature works out of the box on the dev instance; the Site preference wins
 * when present.
 */

var Site = require('dw/system/Site');

// Fixed dev bearer token (already present in the repo's Mirakl controller).
var DEFAULT_BEARER_TOKEN = 'eyJraWQiOiJ2NmtGd2FYSWFjcUxWN3JFaXZNUmJqVTZFalhMakEzSlFhOV9LMzZxd2k0IiwiYWxnIjoiUlMyNTYifQ.eyJpc3MiOiJodHRwczovL2F1dGgtZGV2Lm1pcmFrbC5uZXQiLCJzdWIiOiJkQ1RrMENzd0hmQ3BkWS1KYXpGZlJ5WmtMaXBjSnR0TFdhbVhNajBhIiwiYXVkIjoibXBfdGVuYW50Om5hZ2Fycm9hdS1kZXYiLCJodHRwczovL21pcmFrbC5jb20vdHlwIjoib2F0djEiLCJpYXQiOjE3NjA0MjY1NTMsImp0aSI6IjAxSzdHU0pXSFQ1MjdXM0s5S0FLMEJIRzcxIn0.Zx6JFvrPcd_2pxXsAwgHC1YVDBb8LuD8FiBG_ndCizSHWoSPnv7mgQKLWtDkxoKhCOCm4Oog9Fxpllad68BXxcpbkVgQlfF7M6dy0rNSwL54axh8XGW4XY4Zqt4Y7UUCV5HPC4E-DxFWMI08Kqy1gxIkB8mN0s14PNCFRdnCRb3k36hvi3I-OspKSqFbDypmYGtrf-WJDaI8qJ2uqIa9fn8EeX-SQ4QsplML4Nzd89drTEH6sj7v3oYFFSlG8AsvHP-lTPOu_6laNYTL6g0G782tFmOpCzs831ImAaf4e_zKUp6MqjinVra_dEAEGwrqHc6r9FXcqOahe-O5nE5UZw';

/**
 * Resolves the Mirakl bearer token, preferring the Site preference.
 *
 * @returns {string} the raw bearer token
 */
function getBearerToken() {
    var pref = Site.getCurrent().getCustomPreferenceValue('miraklBearerToken');
    return pref || DEFAULT_BEARER_TOKEN;
}

module.exports = {
    // Channel used to fetch the Myer One price from Mirakl.
    CHANNEL_CODE: 'MYERONE',

    /**
     * Authorization header value for the Mirakl service.
     *
     * @returns {string} "bearer <token>"
     */
    getAuthorization: function () {
        return 'bearer ' + getBearerToken();
    }
};
