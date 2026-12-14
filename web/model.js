export const STUDIO_ID = 61997n;
export const FEE_CEILING = 200000000000000000n;
export const EXPLORER = 'https://explorer-studio-dev.genlayer.com';
export function fields(contract,incident) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(contract) || /^0x0{40}$/.test(contract)) throw Error('Enter a valid deployed contract address.');
  if (!/^[a-z0-9]{12}$/.test(incident)) throw Error('Enter a 12-character incident ID.');
  return { address:contract, incident };
}
export function parseReceipt(raw,incident) {
  if (raw === '') return null;
  const p=JSON.parse(raw);
  if (p.incident_id!==incident || !['eligible','duration_below_threshold','impact_below_major','actions_not_listed'].includes(p.reason) ||
     !Number.isSafeInteger(p.duration_ms) || p.duration_ms<=0 || !Number.isInteger(p.credit_bps) || p.credit_bps<0 || p.credit_bps>10000 ||
     (p.reason==='eligible' ? p.credit_bps===0 : p.credit_bps!==0)) throw Error('Unexpected receipt schema.');
  return p;
}
export function maxFee(fees){
  const value=BigInt(fees.feeValue);
  if(value<0n || value>FEE_CEILING) throw Error('Network estimate exceeds the 0.2 test GEN safety limit.');
  return value;
}
