import { isIPv6 } from 'node:net';

const IPV4_IN_IPV6 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;
const IPV6_GROUPS = 8;
const NETWORK_GROUPS = 4;

/**
 * What a limit per address counts by. One IPv6 customer usually has a whole /64 and can use a new address in it
 * for every request, so all of it counts as one.
 */
export function addressKey(address: string): string {
  const plain = address.split('%')[0] ?? address;
  const v4 = IPV4_IN_IPV6.exec(plain)?.[1];
  if (v4) return v4;
  if (!isIPv6(plain)) return address;
  const [head = '', tail] = plain.toLowerCase().split('::');
  const groups = (part: string): string[] => (part === '' ? [] : part.split(':'));
  const left = groups(head);
  const right = tail === undefined ? [] : groups(tail);
  // "::" stands for as many zero groups as are missing. An embedded IPv4 end takes two groups, but never in a /64.
  const gap = tail === undefined ? [] : new Array<string>(Math.max(0, IPV6_GROUPS - left.length - right.length)).fill('0');
  const network = [...left, ...gap, ...right].slice(0, NETWORK_GROUPS).map((g) => g.replace(/^0+(?=.)/, ''));
  return `${network.join(':')}::/64`;
}
