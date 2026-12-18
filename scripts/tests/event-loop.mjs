// 文件内私有 f_；包内协作 i_；测试专用 t_；无前缀为公开接口。

/** 等待宿主投递一条消息，让已排队的异步工作有机会执行。 */
export function i_waitForEventLoopTurn() {
  const { port1, port2 } = new MessageChannel();
  return new Promise(resolve => {
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
