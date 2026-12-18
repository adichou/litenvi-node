// HTTP 门面测试共用的请求夹具；仅提供辅助函数，不注册用例。
/** URL 注入请求夹具：公开 request 接口，超时销毁请求以保证失败用例能收尾。 */
export function i_urlInjectionRequest(client, options) {
  return new Promise((resolve, reject) => {
    const req = client.request(options, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => { cleanup(); resolve({ status: res.statusCode, body }); });
      res.on('error', error => { cleanup(); reject(error); });
    });
    const deadline = AbortSignal.timeout(2000);
    // 虚拟请求可能没有宿主句柄，保持事件循环直到请求结束或超时。
    const { port1, port2 } = new MessageChannel();
    port1.ref();
    const onTimeout = () => req.destroy(new Error('URL 注入请求超时'));
    const cleanup = () => {
      deadline.removeEventListener('abort', onTimeout);
      port1.close();
      port2.close();
    };
    deadline.addEventListener('abort', onTimeout, { once: true });
    req.on('error', error => { cleanup(); reject(error); });
    req.end();
  });
}
