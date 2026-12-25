extends "res://stage.gd"
var mat := ShaderMaterial.new()
func build():
 radius = 5.8
 elevation = .66
 target.y = .43
 var shader := Shader.new()
 shader.code = """
shader_type spatial;
uniform int mode = 0;
varying vec3 pos;
void vertex(){pos=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;}
void fragment(){
 float d=length(pos.xz);
 float ring=1.0-smoothstep(0.0,0.16,abs(d-mod(TIME*1.3,3.0)));
 float heat=smoothstep(0.0,1.6,pos.y);
 vec2 rain=fract(vec2(pos.x*6.0+pos.z*9.0,(pos.y+TIME*2.3)*1.4));
 float drop=step(.94,rain.x)*step(.73,rain.y);
 vec3 tint=mode==0 ? vec3(.08,.8,.71)*ring : (mode==1 ? mix(vec3(.12,.15,.45),vec3(1.,.31,.04),heat) : vec3(.52,.71,.93)*drop);
 ALBEDO=vec3(.08,.18,.22)+tint;
 EMISSION=tint*.49;
 ROUGHNESS=mode==2 ? .17 : .59;
}
"""
 mat.shader = shader
 cylinder("steel",Vector3(0,-.053,0),.1,4.64).material_override = mat
 for i in 20:
  var at = Vector3(sin(i*2.4),0,cos(i*2.4))*sqrt(i+.1)*.44
  var h = .28+1.15*absf(sin(i*17.))
  cylinder("steel",at+Vector3.UP*h*.5,h,.36).material_override = mat
 caption("Scanner   /   Sonar")

func act():
 mat.set_shader_parameter("mode",turns%3)
 play("tool_scan")
 caption("Scanner   /   "+["Sonar","Thermal","Rain glass"][turns%3])
