// Loaded before every test: the apps they start use the prices that come with the code, whatever the newest ones are.
process.env.TOKENCOSTLENS_PRICES ??= 'data:application/json,{}'
