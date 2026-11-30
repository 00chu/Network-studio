import type { Device } from '../engine/model'

type CatalogEntry = readonly [kind: Device['kind'], label: string, models: readonly string[]]
export const catalog: ReadonlyArray<{ label: string; color: string; entries: readonly CatalogEntry[] }> = [
  { label: '클라이언트', color: '#78bdff', entries: [
    ['host', '클라이언트 장비', ['PC', 'Laptop', 'Mobile', 'Tablet', 'Browser', 'API Client', 'IoT Device']],
  ] },
  { label: '네트워크', color: '#ffc47d', entries: [
    ['switch', '스위치 · 허브', ['Hub', 'L2 Switch', 'L3 Switch', 'Wireless Access Point']],
    ['router', '라우터 · 게이트웨이', ['Router', 'Modem', 'Internet', 'NAT Gateway', 'VPN Gateway', 'Load Balancer', 'API Gateway']],
    ['firewall', '방화벽', ['Firewall', 'pfSense', 'OPNsense', 'FortiGate', 'Cisco ASA']],
  ] },
  { label: '애플리케이션', color: '#d3abfc', entries: [
    ['web', '웹서버 · 프록시', ['Nginx', 'Apache HTTP Server', 'Microsoft IIS', 'Caddy', 'Lighttpd', 'HAProxy', 'Traefik', 'Envoy', 'Web Server']],
    ['app', '애플리케이션 서버', ['Spring Boot', 'Apache Tomcat', 'Node.js', 'Express', 'Django', 'FastAPI', 'ASP.NET Core', 'WildFly', 'Jetty', 'WebSocket Server']],
  ] },
  { label: '데이터', color: '#71d8bc', entries: [
    ['database', '데이터베이스', ['PostgreSQL', 'MySQL', 'MariaDB', 'Oracle Database', 'SQL Server', 'MongoDB', 'SQLite']],
    ['cache', '캐시', ['Redis', 'Valkey', 'Memcached']],
    ['broker', '메시지 브로커', ['Kafka', 'RabbitMQ', 'NATS', 'ActiveMQ', 'Mosquitto']],
  ] },
  { label: '서비스 · 기타', color: '#f49fa9', entries: [
    ['service', '네트워크 서비스', ['DNS Server', 'DHCP Server', 'NTP Server', 'File Server', 'Authentication Server', 'SSO Server', 'SIP Server', 'RTP Media Server']],
    ['custom', '사용자 정의 장비', []],
  ] },
]

export function deviceColor(kind: Device['kind']) {
  return catalog.find(group => group.entries.some(([entry]) => entry === kind))?.color ?? '#bdeb75'
}
