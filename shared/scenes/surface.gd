extends "res://stage.gd"
var mats := []
func build():
 radius = 5.1
 target.y = 1.
 for i in 3:
  var label = ["plaster","fir","slab"][i]
  var panel = _box("steel",Vector3((i-1)*1.49,1.,0),Vector3(1.39,2.,.145))
  var shader := Shader.new()
  shader.code = """
shader_type spatial;
uniform sampler2D color_map : source_color, filter_linear_mipmap;
uniform sampler2D relief : filter_linear_mipmap;
uniform bool enabled = true;
void fragment(){
 vec3 packed = texture(relief,UV).rgb;
 ALBEDO = texture(color_map,UV).rgb;
 ROUGHNESS = enabled ? packed.b : 0.9;
 vec2 slope = packed.rg * 2.0 - 1.0;
 NORMAL_MAP = enabled ? normalize(vec3(slope,1.0)) * 0.5 + 0.5 : vec3(0.5,0.5,1.0);
}
"""
  var mat := ShaderMaterial.new()
  mat.shader = shader
  mat.set_shader_parameter("color_map",load("res://assets/"+label+".png"))
  mat.set_shader_parameter("relief",load("res://assets/"+label+"_relief.png"))
  panel.material_override = mat
  mats.append(mat)
 caption("Plaster   /   Fir   /   Slab     •     Relief and roughness")

func act():
 for mat in mats: mat.set_shader_parameter("enabled",not active)
 caption("Albedo only" if active else "Relief and roughness")
