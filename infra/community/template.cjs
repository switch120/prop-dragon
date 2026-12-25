'use strict';
// Render a self-contained CloudFormation document, including the exact tested
// Lambda sources. No packaging bucket, deploy framework or extra npm packages.
const fs=require('node:fs');
const path=require('node:path');
const source=name=>fs.readFileSync(path.join(__dirname,name+'.cjs'),'utf8');
const ref=Ref=>({Ref});
const get=(name,key='Arn')=>({'Fn::GetAtt':[name,key]});
const sub=value=>({'Fn::Sub':value});
const keep={DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain'};
const resource=(Type,Properties)=>({Type,Properties});
const string=AllowedPattern=>({Type:'String',AllowedPattern});
const allow=(Action,Resource,Condition)=>({Effect:'Allow',Action,Resource,...(Condition?{Condition}:{})});
const tx={'ForAnyValue:StringEquals':{'dynamodb:EnclosingOperation':['TransactGetItems','TransactWriteItems']}};
function catalog(actions,prefixes,transaction=true){
  return allow(actions,get('Catalog'),{...(transaction?tx:{}),
    'ForAllValues:StringLike':{'dynamodb:LeadingKeys':prefixes},Null:{'dynamodb:LeadingKeys':'false'}});
}
const memberArn=sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/${MembersTable}');
const issuer=sub('https://cognito-idp.${AWS::Region}.${AWS::URLSuffix}/${UserPoolId}');
const bucketArn=get('Objects');
const objects=sub('${Objects.Arn}/*');
const resources={
  Catalog:{...keep,...resource('AWS::DynamoDB::Table',{
    BillingMode:'PAY_PER_REQUEST',OnDemandThroughput:{MaxReadRequestUnits:50,MaxWriteRequestUnits:50},
    TimeToLiveSpecification:{Enabled:true,AttributeName:'pilotExpiresAt'},
    PointInTimeRecoverySpecification:{PointInTimeRecoveryEnabled:true,RecoveryPeriodInDays:35},
    AttributeDefinitions:['pk','sk'].map(AttributeName=>({AttributeName,AttributeType:'S'})),
    KeySchema:[{AttributeName:'pk',KeyType:'HASH'},{AttributeName:'sk',KeyType:'RANGE'}]
  })},
  Objects:{...keep,...resource('AWS::S3::Bucket',{
    PublicAccessBlockConfiguration:{BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true},
    OwnershipControls:{Rules:[{ObjectOwnership:'BucketOwnerEnforced'}]},
    BucketEncryption:{ServerSideEncryptionConfiguration:[{ServerSideEncryptionByDefault:{SSEAlgorithm:'AES256'}}]},
    VersioningConfiguration:{Status:'Enabled'},
    LifecycleConfiguration:{Rules:[
      {Id:'StopUnfinishedTransfers',Status:'Enabled',AbortIncompleteMultipartUpload:{DaysAfterInitiation:1}},
      {Id:'Quarantine',Status:'Enabled',Prefix:'quarantine/',ExpirationInDays:2,
        NoncurrentVersionExpiration:{NoncurrentDays:1}},
      {Id:'PublishedHistory',Status:'Enabled',Prefix:'cleared/',NoncurrentVersionExpiration:{NoncurrentDays:30}},
      {Id:'RemoveEmptyMarkers',Status:'Enabled',ExpiredObjectDeleteMarker:true}
    ]}
  })},
  BucketPolicy:resource('AWS::S3::BucketPolicy',{Bucket:ref('Objects'),
    PolicyDocument:{Version:'2012-10-17',Statement:[
      {Sid:'RequireTLS',Effect:'Deny',Principal:'*',Action:'s3:*',Resource:[bucketArn,objects],
        Condition:{Bool:{'aws:SecureTransport':'false'}}}
    ]}}),
  // Reserve OAC for a later signed delivery path. No distribution or origin
  // read grant is created until build verification and rights checks are live.
  Origin:resource('AWS::CloudFront::OriginAccessControl',{OriginAccessControlConfig:{
    Name:sub('${AWS::StackName}-${AWS::Region}-s3'),OriginAccessControlOriginType:'s3',
    SigningBehavior:'always',SigningProtocol:'sigv4'
  }}),
  Api:resource('AWS::ApiGatewayV2::Api',{Name:ref('AWS::StackName'),ProtocolType:'HTTP'}),
  Auth:resource('AWS::ApiGatewayV2::Authorizer',{
    ApiId:ref('Api'),Name:'cognito-member',AuthorizerType:'JWT',IdentitySource:['$request.header.Authorization'],
    JwtConfiguration:{Audience:[ref('ClientId')],Issuer:issuer}
  }),
  Stage:resource('AWS::ApiGatewayV2::Stage',{
    ApiId:ref('Api'),StageName:'$default',AutoDeploy:true,
    DefaultRouteSettings:{ThrottlingRateLimit:2,ThrottlingBurstLimit:5}
  })
};
function lambda(name,source,statements,variables){
  const connected=name==='Usage'||name==='Privacy';
  if(connected){
    source+='\n'+fs.readFileSync(path.join(__dirname,'../installation.cjs'),'utf8');
    variables={...variables,DESKTOP_KEYS:ref('DesktopKeys'),PROOFS:ref('ProofTable')};
    statements.push(allow(['dynamodb:UpdateItem'],sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/${ProofTable}')));
  }
  const fn=sub('${AWS::StackName}-'+name.toLowerCase());
  const logs=name+'Logs',role=name+'Role';
  resources[logs]=resource('AWS::Logs::LogGroup',{
    LogGroupName:{'Fn::Join':['',['/aws/lambda/',fn]]},RetentionInDays:7
  });
  resources[role]=resource('AWS::IAM::Role',{
    AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[
      {Effect:'Allow',Principal:{Service:'lambda.amazonaws.com'},Action:'sts:AssumeRole'}
    ]},
    Policies:[{PolicyName:'service',PolicyDocument:{Version:'2012-10-17',Statement:[
      ...statements,allow(['logs:CreateLogStream','logs:PutLogEvents'],get(logs))
    ]}}]
  });
  resources[name]=resource('AWS::Lambda::Function',{
    FunctionName:fn,Handler:connected?'index.protectedHandler':'index.handler',Runtime:'nodejs22.x',Architectures:['arm64'],
    Role:get(role),Code:{ZipFile:source},MemorySize:128,Timeout:8,
    Environment:{Variables:{CATALOG:ref('Catalog'),MEMBERS:ref('MembersTable'),...variables}}
  });
}
function bundle(name,...helpers){
  return helpers.reduce((code,mod)=>code.replace("require('./"+mod+".cjs')",()=>
    "(()=>{const module={exports:{}};\n"+source(mod)+"\nreturn module.exports;})()"),source(name));
}
lambda('Privacy',bundle('privacy','identity'),[
  allow(['dynamodb:GetItem','dynamodb:ConditionCheckItem'],memberArn,tx),
  catalog(['dynamodb:GetItem','dynamodb:PutItem'],['MEMBER#*'])
],{ISSUER:issuer,OAUTH_CLIENT:ref('ClientId')});
lambda('Usage',bundle('usage','identity','allowance','packs'),[
  allow(['dynamodb:GetItem','dynamodb:ConditionCheckItem'],memberArn,tx),
  catalog(['dynamodb:GetItem','dynamodb:PutItem'],['USAGE#*','TRIAL#*']),
  catalog(['dynamodb:GetItem'],['HOSTED#*']),
  catalog(['dynamodb:GetItem'],['PAID#*'])
],{ISSUER:issuer,OAUTH_CLIENT:ref('ClientId')});
lambda('Registrar',bundle('registrar','reuse'),[
  allow(['dynamodb:ConditionCheckItem'],memberArn,tx),
  catalog(['dynamodb:GetItem'],['SOURCE#*'],false),
  catalog(['dynamodb:ConditionCheckItem'],['MEMBER#*','SOURCE#*']),
  catalog(['dynamodb:PutItem'],['ASSET#*','OWNER#*','BROWSE#*'])
],{PROVIDERS:'[]',TERMS_VERSION:''});
for(const [handler,endpoint,prefix] of [['Privacy','generation',''],['Usage','usage','Usage']]){
  const integration=prefix+'Integration';
  resources[integration]=resource('AWS::ApiGatewayV2::Integration',{
    ApiId:ref('Api'),IntegrationType:'AWS_PROXY',IntegrationUri:get(handler),
    PayloadFormatVersion:'2.0',TimeoutInMillis:10000
  });
  for(const method of handler==='Usage'?['GET','PATCH','POST']:['GET','PATCH']){
    resources[prefix+method+'Preference']=resource('AWS::ApiGatewayV2::Route',{
      ApiId:ref('Api'),RouteKey:method+' /me/'+endpoint,AuthorizationType:'JWT',AuthorizerId:ref('Auth'),
      Target:sub('integrations/${'+integration+'}')
    });
    resources[prefix+method+'Invoke']=resource('AWS::Lambda::Permission',{
      FunctionName:ref(handler),Principal:'apigateway.amazonaws.com',Action:'lambda:InvokeFunction',
      SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/'+method+'/me/'+endpoint)
    });
  }
}
const template={
  AWSTemplateFormatVersion:'2010-09-09',Description:'Prop Dragon private catalog, generation privacy and offline rights gate',
  Parameters:{UserPoolId:string('us-east-1_[a-zA-Z0-9]+'),ClientId:string('[a-zA-Z0-9]+'),
    DesktopKeys:string('[A-Za-z0-9_-]{59}(,[A-Za-z0-9_-]{59}){0,15}'),
    ProofTable:string('[A-Za-z0-9-]+-Proofs-[a-zA-Z0-9]+'),
    MembersTable:string('prop-dragon-members-Directory-[a-zA-Z0-9]+')},
  Resources:resources,
  Outputs:{ApiUrl:{Value:get('Api','ApiEndpoint')},CatalogName:{Value:ref('Catalog')},
    StorageName:{Value:ref('Objects')},OriginControl:{Value:ref('Origin')},
    ReuseMode:{Value:'disabled'},UsageFunction:{Value:ref('Usage')},PrivacyFunction:{Value:ref('Privacy')},RegistrarFunction:{Value:ref('Registrar')}}
};
if(require.main===module)process.stdout.write(JSON.stringify(template)+'\n');
module.exports=template;
