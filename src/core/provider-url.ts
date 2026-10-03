export function parseProviderBaseUrl(input: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Informe uma URL base válida para o provedor.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('O endereço do provedor deve usar HTTP ou HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Não inclua credenciais na URL do provedor; informe a chave no campo próprio.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('A URL base não pode incluir parâmetros ou fragmentos.');
  }

  const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (parsed.protocol === 'http:' && !loopbackHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error('Provedores remotos devem usar HTTPS; HTTP é permitido somente para servidores locais de loopback.');
  }
  return parsed;
}
