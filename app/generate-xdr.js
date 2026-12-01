import { xdr, Keypair } from '@stellar/stellar-sdk';

// Generate base64 XDR for Symbol('DealCreated')
const symbolDealCreated = xdr.ScVal.scvSymbol('DealCreated');
const symbolB64 = symbolDealCreated.toXDR('base64');
console.log('Symbol("DealCreated") base64:', symbolB64);

// Generate valid test keypairs
const buyerKp = Keypair.random();
const sellerKp = Keypair.random();

console.log('Buyer:', buyerKp.publicKey());
console.log('Seller:', sellerKp.publicKey());

const dealId1 = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const dealId2 = '0x0223456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const buyerRaw = buyerKp.rawPublicKey();
const sellerRaw = sellerKp.rawPublicKey();

const buyerAddress = xdr.ScVal.scvAddress(xdr.ScAddress.scAddressTypeAccountId(buyerRaw));
const sellerAddress = xdr.ScVal.scvAddress(xdr.ScAddress.scAddressTypeAccountId(sellerRaw));

const dealId1Bytes = Buffer.from(dealId1.replace('0x', ''), 'hex');
const dealId2Bytes = Buffer.from(dealId2.replace('0x', ''), 'hex');

const dealId1BytesVal = xdr.ScVal.scvBytes(dealId1Bytes);
const dealId2BytesVal = xdr.ScVal.scvBytes(dealId2Bytes);

const vec1 = xdr.ScVal.scvVec([buyerAddress, sellerAddress, dealId1BytesVal]);
const vec2 = xdr.ScVal.scvVec([sellerAddress, buyerAddress, dealId2BytesVal]);

console.log('Vec1 base64:', vec1.toXDR('base64'));
console.log('Vec2 base64:', vec2.toXDR('base64'));
