/* Which address of this computer a phone on the same wifi can most likely open. */

/* Virtual machines, containers and VPNs have addresses too, that no phone can reach. */
const VIRTUAL =
    /virtual|vethernet|vmware|vbox|hyper-v|wsl|docker|veth|^br-|^(tun|tap|utun|wg|zt|ppg?p)\d*|tailscale|vpn|bluetooth/i,
  HOME = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];

/* The IPv4 addresses, the most likely first. interfaces: as given by os.networkInterfaces() */
export function lanAddresses(interfaces) {
  const rank = ({ name, address }) => {
    const home = HOME.findIndex(re => re.test(address));
    return (VIRTUAL.test(name) ? 10 : 0) + (home < 0 ? HOME.length : home);
  };
  return Object.entries(interfaces)
    .flatMap(([name, l]) => l.filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ name, address: a.address })))
    .filter(a => !a.address.startsWith('169.254.')) // Given by the system when there is no network
    .map((a, i) => [rank(a), i, a.address])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(x => x[2]);
}
