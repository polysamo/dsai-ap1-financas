import {
  CHAVE_BACKUP, gravarCopia, pedirEscrita, podeEscrever, temNomeDeErro,
  type AmbienteBackup, type PastaBackup,
} from '../storage/backup';
import { CHAVE_ESTADO, exportarJson, importarJson } from '../storage/storage';
import type { Store } from './store';

const INTERVALO_COPIAS = 24 * 60 * 60 * 1000;
const INTERVALO_VERIFICACAO = 60 * 1000;

interface Vinculo {
  id: string;
  ultima?: { em: number; resumo: string };
}

type Situacao =
  | 'indisponivel' | 'carregando' | 'desligado' | 'ativo' | 'sem-dados'
  | 'sem-permissao' | 'dados-invalidos' | 'falha';

interface EstadoBackup {
  situacao: Situacao;
  pasta: string | null;
  ultimaCopia: number | null;
  aviso: string | null;
}

export const BACKUP_INDISPONIVEL: EstadoBackup = {
  situacao: 'indisponivel', pasta: null, ultimaCopia: null, aviso: null,
};

export class BackupAutomatico {
  private estado: EstadoBackup;
  private ouvintes = new Set<() => void>();
  private pastaAtual: { id: string; pasta: PastaBackup } | null = null;
  private falhaDeGravacao: { id: string; ultimaCopia: number | null } | null = null;
  private geracao = 0;

  constructor(private readonly storage: Storage, private readonly ambiente: AmbienteBackup | null) {
    this.estado = ambiente ? { ...BACKUP_INDISPONIVEL, situacao: 'carregando' } : BACKUP_INDISPONIVEL;
  }

  getSnapshot = (): EstadoBackup => this.estado;

  subscribe = (ouvinte: () => void): (() => void) => {
    this.ouvintes.add(ouvinte);
    return () => { this.ouvintes.delete(ouvinte); };
  };

  iniciar(store: Store, janela: Window): () => void {
    if (!this.ambiente) return () => undefined;
    const verificar = () => { void this.verificar(); };
    const aoMudarStorage = (evento: StorageEvent) => {
      if (evento.key === null || evento.key === CHAVE_ESTADO || evento.key === CHAVE_BACKUP) verificar();
    };
    const parar = store.subscribe(verificar);
    const timer = janela.setInterval(verificar, INTERVALO_VERIFICACAO);
    janela.addEventListener('storage', aoMudarStorage);
    janela.addEventListener('focus', verificar);
    janela.addEventListener('pageshow', verificar);
    janela.document.addEventListener('visibilitychange', verificar);
    verificar();
    return () => {
      this.geracao++;
      parar();
      janela.clearInterval(timer);
      janela.removeEventListener('storage', aoMudarStorage);
      janela.removeEventListener('focus', verificar);
      janela.removeEventListener('pageshow', verificar);
      janela.document.removeEventListener('visibilitychange', verificar);
    };
  }

  escolherPasta = async (): Promise<void> => {
    const ambiente = this.ambiente;
    if (!ambiente) return;
    const geracao = this.geracao;
    this.publicar({ aviso: null });
    try {
      const anterior = this.lerVinculo()?.id;
      const pasta = await ambiente.escolherPasta();
      if (await podeEscrever(pasta) !== 'granted') {
        this.publicar({ aviso: 'O navegador não autorizou a escrita na pasta escolhida.' });
        return;
      }

      await ambiente.comExclusao(async () => {
        const continua = () => geracao === this.geracao && this.lerVinculo()?.id === anterior;
        if (!continua()) return;
        if (anterior) {
          const pastaAnterior = await ambiente.lerPasta(anterior);
          if (pastaAnterior && await pasta.isSameEntry(pastaAnterior)) return;
          if (!continua()) return;
        }
        const id = ambiente.novoId();
        await ambiente.salvarPasta(id, pasta);
        try {
          // Publicar o vínculo por último permite manter a pasta anterior se a troca falhar.
          if (!continua()) {
            await ambiente.removerPasta(id);
            return;
          }
          this.salvarVinculo({ id });
        } catch (erro) {
          await ambiente.removerPasta(id).catch(() => undefined);
          throw erro;
        }
        if (anterior) await ambiente.removerPasta(anterior).catch(() => undefined);
      });
      await this.tentarNovamente();
    } catch (erro) {
      if (!temNomeDeErro(erro, 'AbortError') && geracao === this.geracao) {
        this.publicar({ aviso: 'Não foi possível configurar a pasta de backup. Tente escolher a pasta novamente.' });
      }
    }
  };

  reautorizar = async (): Promise<void> => {
    const atual = this.pastaAtual;
    if (!atual) return;
    try {
      if (this.lerVinculo()?.id !== atual.id) return;
      this.publicar({ aviso: null });
      // O pedido precisa ocorrer no gesto do usuário, antes de esperar IndexedDB ou Web Locks.
      await pedirEscrita(atual.pasta);
      await this.tentarNovamente();
    } catch {
      this.publicar({ aviso: 'Não foi possível pedir autorização. Escolha a pasta novamente ou exporte os dados.' });
    }
  };

  tentarNovamente = async (): Promise<void> => {
    this.falhaDeGravacao = null;
    this.publicar({ aviso: null });
    await this.verificar();
  };

  desvincular = async (): Promise<boolean> => {
    const ambiente = this.ambiente;
    if (!ambiente) return true;
    this.geracao++;
    try {
      const vinculo = this.lerVinculo();
      // As outras abas checam este vínculo antes de começar a escrever, inclusive sob a trava.
      this.storage.removeItem(CHAVE_BACKUP);
      this.semPasta();
      this.publicar({ aviso: null });
      if (vinculo) await ambiente.comExclusao(() => ambiente.removerPasta(vinculo.id));
      return true;
    } catch {
      this.publicar({ aviso: 'Não foi possível remover a configuração de backup do navegador.' });
      return false;
    }
  };

  private async verificar(): Promise<void> {
    const ambiente = this.ambiente;
    if (!ambiente) return;
    const geracao = this.geracao;
    try {
      if (!this.lerVinculo()) {
        this.semPasta();
        return;
      }
      await ambiente.comExclusao(async () => {
        if (geracao !== this.geracao) return;
        const vinculo = this.lerVinculo();
        if (!vinculo) {
          this.semPasta();
          return;
        }
        const continua = () => geracao === this.geracao && this.lerVinculo()?.id === vinculo.id;
        const pasta = await ambiente.lerPasta(vinculo.id);
        if (!continua()) return;
        this.pastaAtual = pasta ? { id: vinculo.id, pasta } : null;
        const ultimaCopia = vinculo.ultima?.em ?? null;
        this.publicar({ pasta: pasta?.name ?? null, ultimaCopia });
        if (!pasta) {
          this.publicar({ situacao: 'falha' });
          return;
        }
        try {
          const permissao = await podeEscrever(pasta);
          if (!continua()) return;
          if (permissao !== 'granted') {
            this.publicar({ situacao: 'sem-permissao' });
            return;
          }
          const bruto = this.storage.getItem(CHAVE_ESTADO);
          if (bruto === null) {
            this.publicar({ situacao: 'sem-dados' });
            return;
          }
          const leitura = importarJson(bruto);
          if (!leitura.ok) {
            this.publicar({ situacao: 'dados-invalidos' });
            return;
          }
          if (this.falhaDeGravacao?.id === vinculo.id && this.falhaDeGravacao.ultimaCopia === ultimaCopia) {
            this.publicar({ situacao: 'falha' });
            return;
          }
          this.publicar({ situacao: 'ativo' });
          const agora = Date.now();
          if (ultimaCopia !== null && agora - ultimaCopia < INTERVALO_COPIAS) return;
          const conteudo = exportarJson(leitura.valor);
          const resumo = await ambiente.resumir(conteudo);
          if (!continua() || resumo === vinculo.ultima?.resumo) return;

          // Uma outra aba pode salvar (ou apagar) durante o cálculo do resumo.
          if (this.storage.getItem(CHAVE_ESTADO) !== bruto) return;
          if (await gravarCopia(pasta, conteudo, agora, ambiente.novoId(), continua) && continua()) {
            const em = Date.now();
            this.salvarVinculo({ id: vinculo.id, ultima: { em, resumo } });
            this.publicar({ ultimaCopia: em, aviso: null });
          }
        } catch (erro) {
          if (!continua()) return;
          if (temNomeDeErro(erro, 'NotAllowedError') && await podeEscrever(pasta).catch(() => 'denied') !== 'granted') {
            this.publicar({ situacao: 'sem-permissao' });
          } else {
            this.falhaDeGravacao = { id: vinculo.id, ultimaCopia };
            this.publicar({ situacao: 'falha' });
          }
        }
      });
    } catch {
      if (geracao === this.geracao) this.publicar({ situacao: 'falha' });
    }
  }

  private lerVinculo(): Vinculo | null {
    const bruto = this.storage.getItem(CHAVE_BACKUP);
    if (bruto === null) return null;
    try {
      const vinculo = JSON.parse(bruto) as Partial<Vinculo> | null;
      if (typeof vinculo?.id !== 'string') return null;
      const ultima = vinculo.ultima;
      if (ultima && typeof ultima.resumo === 'string' && Number.isFinite(new Date(ultima.em).getTime())) {
        return { id: vinculo.id, ultima };
      }
      return { id: vinculo.id };
    } catch {
      return null;
    }
  }

  private salvarVinculo(vinculo: Vinculo): void {
    this.storage.setItem(CHAVE_BACKUP, JSON.stringify(vinculo));
  }

  private semPasta(): void {
    this.pastaAtual = null;
    this.falhaDeGravacao = null;
    this.publicar({ situacao: 'desligado', pasta: null, ultimaCopia: null });
  }

  private publicar(parcial: Partial<EstadoBackup>): void {
    const novo = { ...this.estado, ...parcial };
    if (novo.situacao === this.estado.situacao && novo.pasta === this.estado.pasta &&
        novo.ultimaCopia === this.estado.ultimaCopia && novo.aviso === this.estado.aviso) return;
    this.estado = novo;
    this.ouvintes.forEach((ouvinte) => ouvinte());
  }
}
