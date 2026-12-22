// There is intentionally no live mode in the demo payment implementation.
function isGiftDemo(env=process.env) {
 return env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='demo' &&
   (env.VERCEL_TARGET_ENV===undefined || env.VERCEL_TARGET_ENV==='preview');
}
function testPaymentsEnabled(env=process.env) {
 return isGiftDemo(env) && /^sk_test_[A-Za-z0-9_]+$/.test(env.STRIPE_TEST_SECRET_KEY||'');
}
function testWebhookEnabled(env=process.env) {
 return testPaymentsEnabled(env) && /^whsec_[A-Za-z0-9_]+$/.test(env.STRIPE_TEST_WEBHOOK_SECRET||'');
}
module.exports={isGiftDemo,testPaymentsEnabled,testWebhookEnabled};
