'use strict';
const {buildSync} = require('esbuild');
const code = buildSync({entryPoints:[require.resolve('./handler.cjs')],platform:'node',target:'node22',
  bundle:true,external:['@aws-sdk/*'],write:false,minify:true,charset:'ascii'}).outputFiles[0].text;
const ref = Ref=>({Ref}), att = (id,k='Arn')=>({'Fn::GetAtt':[id,k]}), sub = value=>({'Fn::Sub':value});
const Resources = {};
function add(id,type,Properties) {
  Resources[id]={Type:'AWS::'+type, Properties};
  return ref(id);
}
const table = add('Subscribers','DynamoDB::Table',{
  BillingMode:'PAY_PER_REQUEST', SSESpecification:{SSEEnabled:true},
  PointInTimeRecoverySpecification:{PointInTimeRecoveryEnabled:true,RecoveryPeriodInDays:7},
  TimeToLiveSpecification:{AttributeName:'ttl',Enabled:true},
  AttributeDefinitions:['id','queue','due'].map(AttributeName=>({AttributeName,AttributeType:AttributeName==='due'?'N':'S'})),
  KeySchema:[{AttributeName:'id',KeyType:'HASH'}],
  GlobalSecondaryIndexes:[{IndexName:'Due',KeySchema:[{AttributeName:'queue',KeyType:'HASH'},{AttributeName:'due',KeyType:'RANGE'}],
    Projection:{ProjectionType:'KEYS_ONLY'}}]
});
Object.assign(Resources.Subscribers,{DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain'});
const origin = 'https://propdragon.aethercode.com';
const api = add('Api','ApiGatewayV2::Api',{Name:'prop-dragon-newsletter',ProtocolType:'HTTP',
  CorsConfiguration:{AllowOrigins:[origin,'https://propdragon.app','https://www.aethercode.com'],AllowMethods:['POST'],AllowHeaders:['content-type'],MaxAge:600}});
add('Stage','ApiGatewayV2::Stage',{ApiId:api,StageName:'$default',AutoDeploy:true,
  DefaultRouteSettings:{ThrottlingRateLimit:3,ThrottlingBurstLimit:12}});
const allow = (Action,Resource,Condition)=>({Effect:'Allow',Action,Resource,Condition});
const parameter = name=>allow('ssm:GetParameter',sub('arn:aws:ssm:us-east-1:${AWS::AccountId}:parameter/prop-dragon/newsletter/'+name));
const directory = sub('arn:aws:dynamodb:us-east-1:${AWS::AccountId}:table/${Members}');
const sender = allow('ses:SendEmail',sub('arn:aws:ses:us-east-1:${AWS::AccountId}:identity/aethercode.com'),
  {StringEquals:{'ses:FromAddress':ref('Sender')}});
function lambda(id,handler,variables,rules,timeout=15) {
  const name = 'prop-dragon-newsletter-'+id.toLowerCase();
  add(id+'Logs','Logs::LogGroup',{LogGroupName:'/aws/lambda/'+name,RetentionInDays:7});
  add(id+'Role','IAM::Role',{
    AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[
      {Effect:'Allow',Action:'sts:AssumeRole',Principal:{Service:'lambda.amazonaws.com'}}]},
    Policies:[{PolicyName:'Newsletter',PolicyDocument:{Version:'2012-10-17',Statement:[
      allow(['logs:CreateLogStream','logs:PutLogEvents'],att(id+'Logs')),
      allow(['dynamodb:GetItem','dynamodb:PutItem','dynamodb:ConditionCheckItem'],att('Subscribers')),...rules
    ]}}]
  });
  return add(id,'Lambda::Function',{FunctionName:name,Handler:'index.'+handler,Runtime:'nodejs22.x',
    Timeout:timeout,MemorySize:256,Architectures:['arm64'],Role:att(id+'Role'),Code:{ZipFile:{'Fn::FindInMap':['Bundles','Newsletter','Code']}},
    Environment:{Variables:{SUBSCRIBERS:table,...variables}}});
}
lambda('Signup','publicApi',{SENDER:ref('Sender'),OPEN:ref('Open')},
  [sender,allow(['dynamodb:DeleteItem','dynamodb:UpdateItem'],att('Subscribers'))]);
lambda('Events','events',{SYNC:ref('Sync')},[parameter('signature')],25);
lambda('Worker','worker',{MEMBERS:ref('Members'),START:ref('Start'),SYNC:ref('Sync'),SENDER:ref('Sender')},[
  parameter('mailtrap'),sender,allow('dynamodb:UpdateItem',att('Subscribers')),
  allow('dynamodb:Query',sub('${Subscribers.Arn}/index/Due')),
  allow('dynamodb:Scan',directory,{
    'ForAllValues:StringEquals':{'dynamodb:Attributes':['id','role','status','email','marketingSource','marketingUpdatedAt','marketingOptIn']},
    StringEquals:{'dynamodb:Select':'SPECIFIC_ATTRIBUTES'},
    Null:{'dynamodb:Attributes':'false'}}),
  allow('dynamodb:UpdateItem',directory,{
    'ForAllValues:StringEquals':{'dynamodb:Attributes':['id','marketingSource','marketingUpdatedAt','marketingOptIn']},
    Null:{'dynamodb:Attributes':'false'}})
],90);
Resources.Worker.Properties.ReservedConcurrentExecutions=1;
add('Timer','Events::Rule',{ScheduleExpression:'rate(5 minutes)',
  State:{'Fn::If':['Accepting','ENABLED','DISABLED']},Targets:[{Id:'Worker',Arn:att('Worker')}]});
add('TimerInvoke','Lambda::Permission',{FunctionName:ref('Worker'),Principal:'events.amazonaws.com',Action:'lambda:InvokeFunction',SourceArn:att('Timer')});
for (const [id,paths] of [['Signup',['subscribe','confirm']],['Events',['mailtrap']]]) {
  add(id+'Integration','ApiGatewayV2::Integration',{ApiId:api,IntegrationType:'AWS_PROXY',
    IntegrationUri:att(id),PayloadFormatVersion:'2.0',TimeoutInMillis:29000});
  for (const path of paths) {
    add(path+'Route','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /'+path,Target:sub('integrations/${'+id+'Integration}')});
    add(path+'Invoke','Lambda::Permission',{FunctionName:ref(id),Action:'lambda:InvokeFunction',
      Principal:'apigateway.amazonaws.com',SourceAccount:ref('AWS::AccountId'),
      SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/'+path)});
  }
}
const flag = {Type:'String',AllowedValues:['yes','no'],Default:'no'};
// Store the shared bundle once to stay within CloudFormation's inline template limit.
const template = {Mappings:{Bundles:{Newsletter:{Code:code}}},AWSTemplateFormatVersion:'2010-09-09',Resources,Parameters:{
  Members:{Type:'String',AllowedPattern:'prop-dragon-members-Directory-[A-Za-z0-9]+'},
  Sender:{Type:'String',AllowedPattern:'[a-z0-9.-]+@aethercode[.]com'},
  Start:{Type:'String',AllowedPattern:'[0-9]{13}'},Open:flag, Sync:flag
},Conditions:{Accepting:{'Fn::Equals':[ref('Open'),'yes']}},
Outputs:{Api:{Value:att('Api','ApiEndpoint')},Subscribers:{Value:table}}};
if(require.main===module) console.log(JSON.stringify(template));
module.exports = template;
