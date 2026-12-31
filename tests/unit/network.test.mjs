import test from 'node:test';
import assert from 'node:assert/strict';
import { lanAddresses } from '../../app/network.mjs';

const ip = (address, more) => ({ address, family: 'IPv4', internal: false, ...more });

test('should put the wifi address before those of virtual machines and VPNs', () => {
  assert.deepEqual(
    lanAddresses({
      'vEthernet (WSL)': [ip('172.28.0.1')],
      'VirtualBox Host-Only Network': [ip('192.168.56.1')],
      utun3: [ip('10.8.0.2')],
      Ethernet: [ip('10.0.0.5')],
      'Wi-Fi': [ip('fe80::1', { family: 'IPv6' }), ip('192.168.1.42')],
    }),
    ['192.168.1.42', '10.0.0.5', '192.168.56.1', '10.8.0.2', '172.28.0.1'],
  );
});
test('should leave out what no other device can reach', () => {
  assert.deepEqual(lanAddresses({ lo: [ip('127.0.0.1', { internal: true })], en0: [ip('169.254.3.4')] }), []);
});
test('should keep the order of the system between equals', () => {
  assert.deepEqual(lanAddresses({ en0: [ip('192.168.1.2')], en1: [ip('192.168.1.3')] }), ['192.168.1.2', '192.168.1.3']); // prettier-ignore
});
