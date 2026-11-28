import { useRef, useState } from 'react';
import { Botao } from './ui';
import './SelecionarArquivoExtrato.css';

const FORMATOS = {
  CSV: { accept: '.csv,text/csv', extensoes: '.csv' },
  OFX: { accept: '.ofx,.qfx', extensoes: '.ofx ou .qfx' },
};

interface Props {
  formato: keyof typeof FORMATOS;
  nomeArquivo: string | null;
  carregarArquivo: (arquivo: File) => Promise<void>;
  informarErro: (mensagem: string) => void;
}

export function SelecionarArquivoExtrato({ formato, nomeArquivo, carregarArquivo, informarErro }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const { accept, extensoes } = FORMATOS[formato];

  return (
    <div
      role="group"
      aria-label={`Área para soltar arquivos ${formato}`}
      className={`extrato-arquivo${arrastando ? ' extrato-arquivo--ativo' : ''}`}
      onDragOver={(e) => {
        const { types, items } = e.dataTransfer;
        if (!types.includes('Files') && !Array.from(items).some((item) => item.kind === 'file')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setArrastando(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setArrastando(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setArrastando(false);
        const { files, items } = e.dataTransfer;
        const arquivo = files[0] ?? Array.from(items).find((item) => item.kind === 'file')?.getAsFile();
        if (arquivo) void carregarArquivo(arquivo);
        else informarErro('Não foi possível obter o arquivo solto. Use “Selecionar arquivo” para tentar novamente.');
      }}
    >
      <p className="extrato-arquivo__texto">Arraste um arquivo {extensoes} aqui ou</p>
      <input
        ref={entrada}
        type="file"
        accept={accept}
        aria-label={`Arquivo ${formato}`}
        tabIndex={-1}
        className="extrato-arquivo__entrada"
        onChange={(e) => {
          const arquivo = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          setArrastando(false);
          if (arquivo) void carregarArquivo(arquivo);
        }}
      />
      <Botao className="extrato-arquivo__botao" variante="secundario" onClick={() => entrada.current?.click()}>
        Selecionar arquivo
      </Botao>
      {nomeArquivo ? <p className="extrato-arquivo__nome" role="status">Arquivo: {nomeArquivo}</p> : null}
    </div>
  );
}
