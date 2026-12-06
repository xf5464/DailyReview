'use strict';
function readBoardHealth(){
 const url=new URL(location.href);
 const body=document.body?.innerText||'';
 return {board:url.pathname==='/thread.php'&&url.searchParams.get('fid')==='510567',
  page:Number(url.searchParams.get('page')||1),
  navigation:Boolean(document.querySelector('#m_pbtntop a[href]')&&document.querySelector('#m_pbtnbtm a[href]')),
  topicRows:document.querySelectorAll('tr.topicrow').length,
  topicLinks:document.querySelectorAll('a.topic[href*="read.php?tid="]').length,
  denied:/验证码|CAPTCHA|访问过于频繁|禁止.*自动|automated traffic|必须登录|没有权限|无权访问|禁止访问|刷新过快/i.test(body),
 };
}
function navigationOnlyBoard(health,url){
 const target=new URL(url);
 return health?.board&&health.navigation&&!health.denied&&health.topicRows===0&&health.topicLinks===0&&health.page===Number(target.searchParams.get('page')||1);
}
module.exports={readBoardHealth,navigationOnlyBoard};
