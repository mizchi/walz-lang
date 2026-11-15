// Executable host contract: fresh handles, checked reads, consume-before-callback drop.
export async function exerciseResourceCore(binary, expected, caught = [], repetitions = 3) {
  const require = (ok, message) => {if (!ok) throw new Error(message);};
  let executions = 0;
  for (const scenario of ['normal','read','factory-1','factory-2','close']) {
    let next = 0, calls = 0, failed = false;
    const live = new Set(), closed = [], error = new Error('host '+scenario);
    const imports = {files:{
      make() {
        calls++;
        if (scenario === 'factory-'+calls) {failed=true; throw error;}
        live.add(++next); return next;
      },
      read(id) {
        require(live.has(id), 'read requires a live handle');
        if (scenario === 'read') {failed=true; throw error;}
        return typeof expected === 'bigint' ? 42n : 42;
      },
      close(id) {
        require(live.delete(id), 'close must consume exactly once'); closed.push(id);
        if (scenario === 'close' && !failed) {failed=true; throw error;}
      },
    },clock:{yield(){}}};
    const {instance} = await WebAssembly.instantiate(binary, imports);
    for (let i=0; i<repetitions; i++) {
      const before = closed.length;
      failed = false;
      let value, exception, raised=false;
      try { value=instance.exports.f(); } catch(e) {exception=e; raised=true;}
      if (raised) {
        if (failed) {
          require(exception === error, 'host exception identity changed: '+scenario+' '+exception);
          require(!caught.includes(scenario), 'host exception should have been caught: '+scenario);
        } else require(expected === 'throw' && exception instanceof WebAssembly.Exception, 'unexpected exception: '+exception);
      } else {
        require(!failed || caught.includes(scenario), 'unexpectedly swallowed host exception: '+scenario);
        require(expected !== 'throw', 'guest throw was lost');
        require(value === (expected === 'unit' ? undefined : expected), 'wrong guest result');
      }
      require(live.size === 0, 'live resource after '+scenario);
      const drops = closed.slice(before);
      require(drops.every((n,j) => j === 0 || n < drops[j-1]), 'cleanup must run in reverse acquisition order');
      executions++;
    }
  }
  return executions;
}
