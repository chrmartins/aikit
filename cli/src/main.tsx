import { lerArgumentos } from '../../core/src/args.js';
import { executarSemTela } from '../../core/src/headless.js';
import { mensagemDeErro } from '../../core/src/util/formato.js';

const argumentos = lerArgumentos(process.argv.slice(2));

try {
  const codigo = await executarSemTela(argumentos);
  if (codigo !== undefined) process.exit(codigo);
  const { abrirInterface } = await import('./ui/App.js');
  await abrirInterface();
} catch (erro) {
  process.stderr.write(`aikit: ${mensagemDeErro(erro)}\n`);
  process.exit(1);
}
