'use strict';
module.exports=({add,ref,att,sub})=>{
  const user='AMAZON_COGNITO_USER_POOLS',iam='AWS_IAM';
  add('Live','AppSync::Api',{Name:'prop-dragon-live',EventConfig:{
    AuthProviders:[{AuthType:user,CognitoConfig:{UserPoolId:ref('Pool'),AwsRegion:'us-east-1',
      AppIdClientRegex:sub('^(${Client}|${DesktopClient})$')}},{AuthType:iam}],
    ConnectionAuthModes:[{AuthType:user}],DefaultPublishAuthModes:[{AuthType:iam}],DefaultSubscribeAuthModes:[{AuthType:user}]
  }});
  add('StudioChannel','AppSync::ChannelNamespace',{ApiId:att('Live','ApiId'),Name:'studio',
    CodeHandlers:`import {util} from '@aws-appsync/utils';
export function onSubscribe(ctx) {
  if (!ctx.identity.sub || ctx.identity.claims.token_use !== 'id' ||
      ctx.info.channel.path !== '/studio/' + (ctx.identity.claims.pd_member || ctx.identity.sub)) util.unauthorized();
}`});
};
