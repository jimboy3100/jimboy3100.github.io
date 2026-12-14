<?php
/**
 * The account gate of the Legend Legacy career service (#259 LL-01, LL-08).
 *
 * nginx asks it before every /career/v1/ request (auth_request, its own small PHP-FPM instance,
 * lm-career-gate.service on 127.0.0.1:63062, so a slow login check never takes a worker of lm-settings).
 * It checks the login with the same verifier as the lm-settings account records
 * (/opt/lm-auth/verified-account.php: lm_verified_account, Google tokeninfo / Facebook Graph): the
 * headers lm-auth ("google:<id token>" or "facebook:<access token>") and username, and the account must
 * be the username, exactly as lm-settings requires. It answers 204 and, only for a verified login, the
 * header X-Career-Account ("google:<sub>" / "facebook:<id>"). nginx then passes that account and the gate
 * key to the career service and drops lm-auth, username and any client copy of the gate headers, so the
 * career service never sees a login token and a claimed id is never an identity.
 *
 * No lm-auth, or a login that is not verified: 204 without the account. The career service then serves
 * the public rankings only and answers 401 for the own records (its 401 carries the CORS headers the
 * browser needs, which an nginx 401 would not).
 */

require_once '/opt/lm-auth/verified-account.php';

header('Cache-Control: no-store');
$auth = $_SERVER['HTTP_LM_AUTH'] ?? '';
$username = $_SERVER['HTTP_USERNAME'] ?? '';
if ($auth !== '' && $username !== '') {
    $account = lm_verified_account($auth, $GOOGLE_AUDIENCES, $FACEBOOK_APPS);
    if ($account !== null && substr($account, strpos($account, ':') + 1) === $username) {
        header('X-Career-Account: ' . $account);
    }
}
http_response_code(204);
