import { useLayoutEffect, useRef } from 'react';

export function useWalletChangeGuard(address: string | null) {
  const generation = useRef(0);
  useLayoutEffect(() => () => { generation.current++; }, [address]);

  return () => {
    const initial = generation.current;
    return () => {
      if (generation.current !== initial) {
        throw new Error('Carteira alterada ou desconectada. Revise os dados antes de tentar novamente.');
      }
    };
  };
}
