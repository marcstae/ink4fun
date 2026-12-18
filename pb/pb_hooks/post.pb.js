routerAdd('POST','/api/eink/internal',(e)=>{
  const token=$os.getenv('LOVE_INTERNAL')
  if(token.length!==64 || !$security.equal(e.request.header.get('X-Love-Internal'),token))throw new ForbiddenError()
  const body=e.requestInfo().body
  const post=require(__hooks+'/post.js')
  let response
  $app.runInTransaction((tx)=>{response=post.handle(tx,body,Date.now())})
  e.response.header().set('Cache-Control','no-store')
  return e.json(response.status||200,response.data)
},$apis.bodyLimit(6200000))
